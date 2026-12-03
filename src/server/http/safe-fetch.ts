import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Outbound HTTP for URLs that originate from the web or from users.
 * Guards against server-side request forgery: only http(s) on default ports, no credentials,
 * and every hop (including redirects) must resolve to a public address.
 */

export type SafeFetchFailure = "dns" | "timeout" | "network" | "blocked_address" | "too_many_redirects";

export type SafeFetchResult =
  | { ok: true; status: number; finalUrl: string; text: string; contentType: string | null }
  | { ok: false; failure: SafeFetchFailure; detail: string };

export type SafeFetchOptions = {
  method?: "GET" | "HEAD";
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  headers?: Record<string, string>;
};

const USER_AGENT = "InternshipFinderBot/1.0 (link verification)";

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((value, octet) => (value << 8) + Number(octet), 0) >>> 0;
}

const BLOCKED_V4: ReadonlyArray<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
];

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const value = ipv4ToInt(address);
    return !BLOCKED_V4.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (value & mask) === (ipv4ToInt(base) & mask);
    });
  }
  if (family === 6) {
    const lower = address.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped?.[1]) return isPublicAddress(mapped[1]);
    if (lower === "::" || lower === "::1") return false;
    if (/^f[cd]/.test(lower)) return false; // unique local fc00::/7
    if (/^fe[89ab]/.test(lower)) return false; // link local fe80::/10
    if (lower.startsWith("ff")) return false; // multicast
    return true;
  }
  return false;
}

/** Validates scheme, port and credentials. Returns the parsed URL or a reason it is not allowed. */
export function validateOutboundUrl(rawUrl: string): { url: URL } | { error: string } {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { error: "not a valid URL" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    return { error: "only http and https are allowed" };
  if (url.username || url.password) return { error: "credentials in URLs are not allowed" };
  if (url.port && url.port !== "80" && url.port !== "443")
    return { error: "non-standard ports are not allowed" };
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal") ||
    host.endsWith(".local")
  ) {
    return { error: "internal hostnames are not allowed" };
  }
  if (isIP(host) && !isPublicAddress(host)) return { error: "non-public addresses are not allowed" };
  return { url };
}

// When all traffic leaves through an HTTP proxy, the proxy resolves names and local DNS may be unavailable.
const usesEgressProxy = Boolean(process.env.HTTPS_PROXY || process.env.https_proxy);

async function resolvesToPublicAddress(hostname: string): Promise<"public" | "private" | "unresolved"> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return isPublicAddress(host) ? "public" : "private";
  try {
    const addresses = await lookup(host, { all: true });
    if (addresses.length === 0) return "unresolved";
    return addresses.every((entry) => isPublicAddress(entry.address)) ? "public" : "private";
  } catch {
    return "unresolved";
  }
}

async function readLimited(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    while (received < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      received += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks).subarray(0, maxBytes));
}

export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const { method = "GET", timeoutMs = 10_000, maxBytes = 400_000, maxRedirects = 5 } = options;
  const signal = AbortSignal.timeout(timeoutMs);
  let current = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const validated = validateOutboundUrl(current);
    if ("error" in validated) return { ok: false, failure: "blocked_address", detail: validated.error };

    const resolution = await resolvesToPublicAddress(validated.url.hostname);
    if (resolution === "private") {
      return { ok: false, failure: "blocked_address", detail: "the host resolves to a non-public address" };
    }
    if (resolution === "unresolved" && !usesEgressProxy) {
      return { ok: false, failure: "dns", detail: "the host name does not resolve" };
    }

    let response: Response;
    try {
      response = await fetch(validated.url, {
        method,
        redirect: "manual",
        signal,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/json;q=0.9,*/*;q=0.8",
          ...options.headers,
        },
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name === "TimeoutError" || name === "AbortError") {
        return { ok: false, failure: "timeout", detail: `no response within ${timeoutMs} ms` };
      }
      const code = (error as { cause?: { code?: string } }).cause?.code;
      if (code === "ENOTFOUND" || code === "EAI_AGAIN")
        return { ok: false, failure: "dns", detail: "the host name does not resolve" };
      return {
        ok: false,
        failure: "network",
        detail: error instanceof Error ? error.message : "request failed",
      };
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => undefined);
      if (!location) {
        return {
          ok: true,
          status: response.status,
          finalUrl: validated.url.href,
          text: "",
          contentType: null,
        };
      }
      current = new URL(location, validated.url).href;
      continue;
    }

    const text = method === "HEAD" ? "" : await readLimited(response, maxBytes);
    return {
      ok: true,
      status: response.status,
      finalUrl: validated.url.href,
      text,
      contentType: response.headers.get("content-type"),
    };
  }
  return { ok: false, failure: "too_many_redirects", detail: `more than ${maxRedirects} redirects` };
}

/** JSON GET against a fixed, trusted API host (official job feeds, search APIs). */
export async function fetchJson(
  url: string,
  init: {
    method?: "GET" | "POST";
    headers?: Record<string, string>;
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<
  { ok: true; status: number; data: unknown } | { ok: false; status: number | null; error: string }
> {
  try {
    const response = await fetch(url, {
      method: init.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(init.timeoutMs ?? 20_000),
      cache: "no-store",
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return { ok: false, status: response.status, error: `HTTP ${response.status}` };
    }
    return { ok: true, status: response.status, data: (await response.json()) as unknown };
  } catch (error) {
    return { ok: false, status: null, error: error instanceof Error ? error.message : "request failed" };
  }
}

/** Only allow redirects to paths inside this app (prevents open-redirect abuse of ?next=). */
export function safeNextPath(value: string | null | undefined, fallback = "/dashboard"): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    value.includes("\n")
  )
    return fallback;
  try {
    const url = new URL(value, "http://localhost");
    return url.origin === "http://localhost" ? `${url.pathname}${url.search}` : fallback;
  } catch {
    return fallback;
  }
}

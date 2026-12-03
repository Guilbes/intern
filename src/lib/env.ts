import "server-only";
import { z } from "zod";

const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
  CRON_SECRET: z.string().min(12),
  OPENAI_API_KEY: optional,
  OPENAI_MODEL: optional,
  SEARCH_PROVIDER: z.enum(["tavily", "brave"]).default("tavily"),
  TAVILY_API_KEY: optional,
  BRAVE_SEARCH_API_KEY: optional,
  USAJOBS_API_KEY: optional,
  USAJOBS_USER_AGENT: optional,
  RESEND_API_KEY: optional,
  EMAIL_FROM: optional,
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | undefined;

/** Validated server environment. Throws a readable error listing what is missing. */
export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration. ${problems}. See .env.example.`);
  }
  cached = parsed.data;
  return cached;
}

export const DEFAULT_OPENAI_MODEL = "gpt-5-mini";

export type IntegrationStatus = {
  openai: boolean;
  webSearch: boolean;
  searchProvider: "tavily" | "brave";
  usajobs: boolean;
  email: boolean;
};

/** Which optional integrations are configured. Only booleans leave the server. */
export function integrationStatus(): IntegrationStatus {
  const e = env();
  return {
    openai: Boolean(e.OPENAI_API_KEY),
    webSearch: e.SEARCH_PROVIDER === "brave" ? Boolean(e.BRAVE_SEARCH_API_KEY) : Boolean(e.TAVILY_API_KEY),
    searchProvider: e.SEARCH_PROVIDER,
    usajobs: Boolean(e.USAJOBS_API_KEY && e.USAJOBS_USER_AGENT),
    email: Boolean(e.RESEND_API_KEY && e.EMAIL_FROM),
  };
}

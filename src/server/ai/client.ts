import "server-only";
import OpenAI from "openai";
import { z } from "zod";
import { DEFAULT_OPENAI_MODEL, env } from "@/lib/env";

let cached: OpenAI | undefined;

export class AiNotConfiguredError extends Error {
  constructor() {
    super("OPENAI_API_KEY is not configured");
    this.name = "AiNotConfiguredError";
  }
}

export function isAiConfigured(): boolean {
  return Boolean(env().OPENAI_API_KEY);
}

function client(): OpenAI {
  const apiKey = env().OPENAI_API_KEY;
  if (!apiKey) throw new AiNotConfiguredError();
  cached ??= new OpenAI({ apiKey, maxRetries: 2, timeout: 60_000 });
  return cached;
}

function model(): string {
  return env().OPENAI_MODEL ?? DEFAULT_OPENAI_MODEL;
}

export type StructuredRequest<T extends z.ZodType> = {
  /** Schema the model must follow: plain objects, arrays, strings, numbers, booleans, enums and nullables only. */
  schema: T;
  schemaName: string;
  system: string;
  user: string;
  maxOutputTokens?: number;
};

/**
 * One structured-output call. The response is constrained by a JSON schema on the API side
 * and validated again here, so callers always receive data of the declared shape.
 */
export async function generateStructured<T extends z.ZodType>(
  request: StructuredRequest<T>,
): Promise<z.infer<T>> {
  const jsonSchema = { ...(z.toJSONSchema(request.schema) as Record<string, unknown>) };
  delete jsonSchema.$schema;
  const completion = await client().chat.completions.create({
    model: model(),
    messages: [
      { role: "system", content: request.system },
      { role: "user", content: request.user },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: request.schemaName, strict: true, schema: jsonSchema },
    },
    max_completion_tokens: request.maxOutputTokens ?? 4000,
  });
  const choice = completion.choices[0];
  if (!choice?.message.content) {
    throw new Error(
      choice?.message.refusal
        ? `The model declined: ${choice.message.refusal}`
        : "The model returned no content",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(choice.message.content);
  } catch {
    throw new Error("The model returned malformed JSON");
  }
  return request.schema.parse(parsed);
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

/** Streams a chat completion as plain text chunks. */
export async function* streamChat(messages: ChatMessage[], maxOutputTokens = 4000): AsyncGenerator<string> {
  const stream = await client().chat.completions.create({
    model: model(),
    messages,
    stream: true,
    max_completion_tokens: maxOutputTokens,
  });
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta.content;
    if (delta) yield delta;
  }
}

export async function generateText(messages: ChatMessage[], maxOutputTokens = 4000): Promise<string> {
  const completion = await client().chat.completions.create({
    model: model(),
    messages,
    max_completion_tokens: maxOutputTokens,
  });
  const content = completion.choices[0]?.message.content;
  if (!content) throw new Error("The model returned no content");
  return content.trim();
}

/** Truncate strings and arrays so a verbose model response cannot fail length validation downstream. */
export function clipJson(value: unknown, limits: { maxString: number; maxArray: number }): unknown {
  if (typeof value === "string")
    return value.length > limits.maxString ? value.slice(0, limits.maxString) : value;
  if (Array.isArray(value)) return value.slice(0, limits.maxArray).map((item) => clipJson(item, limits));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clipJson(item, limits)]));
  }
  return value;
}

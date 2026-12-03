import type { Json } from "./database.types";

/** Store a plain serialisable object in a jsonb column. */
export function toJson<T>(value: T): NonNullable<Json> {
  return value as unknown as NonNullable<Json>;
}

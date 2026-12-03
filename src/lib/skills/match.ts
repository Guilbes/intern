import { SKILL_TAXONOMY, SKILLS_BY_SLUG, type SkillDefinition } from "./taxonomy";

/** Lowercase, collapse whitespace and strip decoration so "Node.JS " and "node.js" compare equal. */
export function normalizeSkillName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[‐-―]/g, "-")
    .replace(/[()\[\],;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// A "word" boundary that also treats + # . as part of a token, so "c" never matches inside "c++",
// "java" never matches "javascript" and ".net" is matched as written.
const BEFORE = "(?<![a-z0-9+#])";
const AFTER = "(?![a-z0-9+#])";

type CompiledSkill = { definition: SkillDefinition; pattern: RegExp };

const COMPILED: CompiledSkill[] = SKILL_TAXONOMY.map((definition) => {
  const alternatives = [...definition.aliases]
    .sort((a, b) => b.length - a.length)
    .map((alias) => escapeRegExp(alias.toLowerCase()).replace(/ /g, "\\s+"));
  return { definition, pattern: new RegExp(`${BEFORE}(?:${alternatives.join("|")})${AFTER}`, "i") };
});

const ALIAS_INDEX: ReadonlyMap<string, string> = (() => {
  const index = new Map<string, string>();
  for (const definition of SKILL_TAXONOMY) {
    index.set(normalizeSkillName(definition.name), definition.slug);
    index.set(definition.slug, definition.slug);
    for (const alias of definition.aliases) index.set(normalizeSkillName(alias), definition.slug);
  }
  return index;
})();

/** Catalog skills mentioned anywhere in a block of text. */
export function findSkillsInText(text: string): string[] {
  if (!text) return [];
  const haystack = text.toLowerCase();
  return COMPILED.filter(({ pattern }) => pattern.test(haystack)).map(({ definition }) => definition.slug);
}

/** Map a free-form skill name ("MS Excel", "Splunk") to a catalog slug, or null if it is not in the catalog. */
export function resolveSkill(name: string): string | null {
  const normalized = normalizeSkillName(name);
  if (!normalized) return null;
  const direct = ALIAS_INDEX.get(normalized);
  if (direct) return direct;
  const found = COMPILED.find(({ pattern }) => pattern.test(normalized));
  return found ? found.definition.slug : null;
}

/** Comparable key for a skill: the catalog slug when known, otherwise the normalized name. */
export function skillKey(name: string): string {
  return resolveSkill(name) ?? `custom:${normalizeSkillName(name)}`;
}

export function skillDisplayName(key: string, fallback?: string): string {
  if (key.startsWith("custom:")) return fallback ?? key.slice("custom:".length);
  return SKILLS_BY_SLUG.get(key)?.name ?? fallback ?? key;
}

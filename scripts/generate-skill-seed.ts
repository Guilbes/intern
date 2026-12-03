import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSkillSeedSql, SKILL_SEED_MIGRATION } from "../src/lib/skills/seed";

const target = resolve(import.meta.dirname, "..", SKILL_SEED_MIGRATION);
writeFileSync(target, buildSkillSeedSql());
console.log(`Wrote ${target}`);

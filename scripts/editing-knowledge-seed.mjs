// Writes supabase/editing-knowledge-seed.sql from Library 2's seed
// (lib/editingKnowledge/seed/techniques.ts, built by seed/sql.ts). Run after
// changing the seed: `node scripts/editing-knowledge-seed.mjs`. Needs Node
// 22.18+ (it imports the TypeScript files directly; both have type-only
// imports). lib/editingKnowledge/seed/techniques.test.ts fails while the file
// and the seed differ, and validates every entry against the schema.
import { writeFileSync } from "node:fs";

// Node notes that the .ts files are ES modules in a package without "type";
// that is expected here, so only that one warning is dropped.
const warn = process.listeners("warning");
process.removeAllListeners("warning");
process.on("warning", (w) => { if (w.code !== "MODULE_TYPELESS_PACKAGE_JSON") warn.forEach((f) => f(w)); });

const { SEED_TECHNIQUES } = await import("../lib/editingKnowledge/seed/techniques.ts");
const { seedSql } = await import("../lib/editingKnowledge/seed/sql.ts");

const out = new URL("../supabase/editing-knowledge-seed.sql", import.meta.url);
writeFileSync(out, seedSql(SEED_TECHNIQUES));
console.log(`Wrote ${SEED_TECHNIQUES.length} techniques to supabase/editing-knowledge-seed.sql`);

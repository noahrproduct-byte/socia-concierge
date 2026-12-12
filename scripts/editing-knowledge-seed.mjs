// Writes supabase/editing-knowledge-seed.sql from Library 2's seed
// (lib/editingKnowledge/seed/techniques.ts, built by seed/sql.ts). Run after
// changing the seed: `node scripts/editing-knowledge-seed.mjs`. Needs Node
// 22.18+ (it imports the TypeScript files directly). The seed imports the
// research entries (lib/editingKnowledge/seed/research/index.ts) by relative
// paths without an extension, as the app's bundler resolves them; the hook
// below resolves those to their .ts files for Node. Every file it loads has
// type-only imports apart from the seed's own files.
// lib/editingKnowledge/seed/techniques.test.ts fails while the file and the
// seed differ, and validates every entry against the schema.
import { writeFileSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (err) {
      if (!specifier.startsWith(".") || /\.[cm]?[jt]s$/.test(specifier)) throw err;
      for (const ext of [".ts", "/index.ts"]) {
        try { return next(specifier + ext, context); } catch { /* try the next */ }
      }
      throw err;
    }
  },
});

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

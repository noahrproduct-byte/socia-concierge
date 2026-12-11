// Installs supabase/cost-ledger.sql and then supabase/cost-ledger-after.sql the way they are run: the first as
// one script (two transactions), the second statement by statement (CREATE INDEX CONCURRENTLY can't run in a
// transaction block, and a multi-statement script is one).
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Execer = { exec: (sql: string) => Promise<unknown> };

export const LEDGER_SQL = readFileSync(join(__dirname, "..", "cost-ledger.sql"), "utf8");
export const AFTER_SQL = readFileSync(join(__dirname, "..", "cost-ledger-after.sql"), "utf8");

/** The after-file's statements 1 to 10, comments removed (the 1b and 2b repairs after them are run only when needed). */
export const afterStatements = (): string[] =>
  AFTER_SQL.split("-- ONLY IF")[0].split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").split(";").map((s) => s.trim()).filter(Boolean);

/** The repairs 1b and 2b. */
export const repairStatements = (): string[] =>
  AFTER_SQL.split("-- ONLY IF")[1].split("\n").slice(1).filter((l) => !l.trim().startsWith("--")).join("\n").split(";").map((s) => s.trim()).filter(Boolean);

export async function installLedger(db: Execer, opts: { after?: boolean } = {}): Promise<void> {
  await db.exec(LEDGER_SQL);
  if (opts.after === false) return;
  for (const s of afterStatements()) await db.exec(s);
}

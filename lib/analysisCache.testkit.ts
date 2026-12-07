// A stand-in for the niche_trends table, for the analysis cache's tests (lib/analysisCache.ts). Test-only.

export type FakeRow = { niche: string; data: unknown; updated_at: string };

export function fakeCacheTable(opts: { failReads?: boolean; failWrites?: boolean } = {}) {
  const rows = new Map<string, FakeRow>();
  const calls = { reads: 0, writes: 0, deletes: 0 };
  const svc = {
    from(table: string) {
      if (table !== "niche_trends") throw new Error(`unexpected table ${table}`);
      return {
        select() {
          return {
            in(_col: string, keys: string[]) {
              calls.reads++;
              if (opts.failReads) return Promise.resolve({ data: null, error: { message: "no table" } });
              return Promise.resolve({ data: keys.flatMap((k) => (rows.has(k) ? [rows.get(k)!] : [])), error: null });
            },
          };
        },
        upsert(list: FakeRow[]) {
          calls.writes++;
          if (opts.failWrites) return Promise.resolve({ error: { message: "refused" } });
          for (const r of list) rows.set(r.niche, { ...r });
          return Promise.resolve({ error: null });
        },
        delete() {
          return {
            like(_col: string, pattern: string) {
              return {
                lt(_c: string, before: string) {
                  calls.deletes++;
                  const prefix = pattern.replace(/%$/, "");
                  for (const [k, r] of rows) if (k.startsWith(prefix) && r.updated_at < before) rows.delete(k);
                  return Promise.resolve({ error: null });
                },
              };
            },
          };
        },
      };
    },
  };
  return { svc, rows, calls };
}

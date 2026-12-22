import path from "node:path";
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
/** Transação já limitada a uma organização. Só `withOrg` a cria. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const isDemo = () => process.env.COMANDA_DEMO === "1";
/**
 * Demonstração alojada sem base de dados: cada instância tem a sua cópia em memória, por isso
 * só se consulta. Com DATABASE_URL, ou em local, cada visitante pode gravar.
 */
export const isReadOnlyDemo = () => isDemo() && Boolean(process.env.VERCEL) && !process.env.DATABASE_URL;

const migrationsFolder = path.join(process.cwd(), "drizzle");

/** PGlite: Postgres a correr dentro do processo. `dir` undefined = só em memória. */
export async function openPglite(dir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  if (dir) (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const db = drizzle({ client: await PGlite.create(dir ? { dataDir: dir } : {}), schema });
  await migrate(db, { migrationsFolder });
  return db as unknown as Db;
}

/** Postgres normal. As migrações correm à parte (`pnpm db:migrate`), nunca ao arrancar. */
export async function openPostgres(url: string): Promise<Db> {
  const { default: postgres } = await import("postgres");
  const { drizzle } = await import("drizzle-orm/postgres-js");
  // prepare: false para funcionar atrás de poolers em modo transação (Neon, Supabase).
  return drizzle({ client: postgres(url, { prepare: false, max: 5 }), schema }) as unknown as Db;
}

const globalDb = globalThis as unknown as { comandaDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  globalDb.comandaDb ??= (async () => {
    if (process.env.DATABASE_URL) return openPostgres(process.env.DATABASE_URL);
    if (isDemo()) return openPglite();
    if (process.env.VERCEL) throw new Error("Falta DATABASE_URL (ou COMANDA_DEMO=1 para a demonstração).");
    return openPglite(path.join(process.cwd(), ".data", "pg"));
  })().catch((e) => {
    globalDb.comandaDb = undefined;
    throw e;
  });
  return globalDb.comandaDb;
}

/**
 * Única porta de entrada para dados de negócio. Muda para o papel `comanda_app` (sujeito a RLS)
 * e fixa a organização; ambos duram só esta transação.
 */
export async function withOrg<T>(db: Db, orgId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    await tx.execute(sql`set local role comanda_app`);
    return fn(tx);
  });
}

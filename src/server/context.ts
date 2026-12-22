import "server-only";
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, isDemo, isReadOnlyDemo, withOrg, type Db, type Tx } from "@/db/client";
import { memberships } from "@/db/schema";
import { getAuth } from "./auth";
import { ensureDemoOrg, SHARED_DEMO_ORG } from "./demo";

export const DEMO_COOKIE = "comanda_demo";
export type Ctx = { orgId: string; userId: string | null; demo: boolean; db: Db };

/** Quem está a pedir e em que organização. Sem sessão válida, segue para /entrar. */
export const getCtx = cache(async (): Promise<Ctx> => {
  const requestHeaders = await headers(); // primeiro: durante a build pára aqui, sem abrir a base de dados
  const db = await getDb();
  if (isDemo()) {
    const visitor = isReadOnlyDemo() ? SHARED_DEMO_ORG : (await cookies()).get(DEMO_COOKIE)?.value;
    if (!visitor || !/^[0-9a-f-]{36}$/.test(visitor)) throw new Error("Demonstração sem visitante: falta o cookie definido em proxy.ts.");
    await ensureDemoOrg(db, visitor);
    return { orgId: visitor, userId: null, demo: true, db };
  }
  const session = await (await getAuth()).api.getSession({ headers: requestHeaders });
  if (!session) redirect("/entrar");
  const [m] = await db.select().from(memberships).where(eq(memberships.userId, session.user.id)).limit(1);
  if (!m) redirect("/entrar?erro=sem-organizacao");
  return { orgId: m.orgId, userId: session.user.id, demo: false, db };
});

/** Lê/escreve dados da organização do pedido atual. Usar em páginas, ações e route handlers. */
export async function run<T>(fn: (tx: Tx, ctx: Ctx) => Promise<T>): Promise<T> {
  const ctx = await getCtx();
  return withOrg(ctx.db, ctx.orgId, (tx) => fn(tx, ctx));
}

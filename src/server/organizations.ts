import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { categories, locations, memberships, organizations } from "@/db/schema";

export const DEFAULT_CATEGORIES = ["Alimentação", "Bebidas", "Rendas e espaço", "Energia e água", "Serviços", "Limpeza e consumíveis", "Outros"];
export const newInboxToken = () => randomBytes(8).toString("hex");

/** Só no registo e na demonstração: a organização e o membro são criados pelo dono da base de dados. */
export async function createOrganization(db: Db, userId: string | null, name: string, id?: string) {
  return db.transaction(async (tx) => {
    const [org] = await tx.insert(organizations).values({ id, name, inboxToken: newInboxToken() }).returning();
    if (userId) await tx.insert(memberships).values({ userId, orgId: org.id });
    // A RLS é forçada também para o dono das tabelas: sem isto falha quando ele não tem BYPASSRLS.
    await tx.execute(sql`select set_config('app.org_id', ${org.id}, true)`);
    await tx.execute(sql`set local role comanda_app`);
    await tx.insert(locations).values({ orgId: org.id, name });
    await tx.insert(categories).values(DEFAULT_CATEGORIES.map((c) => ({ orgId: org.id, name: c })));
    return org;
  });
}

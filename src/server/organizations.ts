import { randomBytes } from "node:crypto";
import type { Db } from "@/db/client";
import { categories, locations, memberships, organizations } from "@/db/schema";

export const DEFAULT_CATEGORIES = ["Alimentação", "Bebidas", "Rendas e espaço", "Energia e água", "Serviços", "Limpeza e consumíveis", "Outros"];
export const newInboxToken = () => randomBytes(8).toString("hex");

/** Corre como dono da base de dados (fora da RLS): só no registo e na demonstração. */
export async function createOrganization(db: Db, userId: string | null, name: string, id?: string) {
  return db.transaction(async (tx) => {
    const [org] = await tx.insert(organizations).values({ id, name, inboxToken: newInboxToken() }).returning();
    if (userId) await tx.insert(memberships).values({ userId, orgId: org.id });
    await tx.insert(locations).values({ orgId: org.id, name });
    await tx.insert(categories).values(DEFAULT_CATEGORIES.map((c) => ({ orgId: org.id, name: c })));
    return org;
  });
}

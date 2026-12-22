import { eq, sql } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";
import { withOrg } from "@/db/client";
import { invoices, organizations, suppliers, TENANT_TABLES } from "@/db/schema";
import { createDraft } from "@/server/invoices";
import { input, setup, type Setup } from "./helpers";

let s: Setup, b: string, invoiceA: string, supplierA: string;
beforeAll(async () => {
  s = await setup();
  b = await s.org("Outro");
  invoiceA = await s.inA((tx) => createDraft(tx, s.a, input(), { source: "manual" }));
  supplierA = (await s.inA((tx) => tx.select().from(suppliers)))[0].id;
});

it("todas as tabelas com org_id têm RLS forçada", async () => {
  const r = (await s.db.execute(sql`select c.relname as t, c.relrowsecurity and c.relforcerowsecurity as ok from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'org_id' where c.relkind = 'r' and c.relname <> 'memberships' order by 1`)) as unknown as { rows: { t: string; ok: boolean }[] };
  expect(r.rows.map((x) => x.t)).toEqual([...TENANT_TABLES].sort());
  expect(r.rows.every((x) => x.ok)).toBe(true);
});
it("a outra organização não vê, não altera e não apaga", async () => {
  await withOrg(s.db, b, async (tx) => {
    expect(await tx.select().from(invoices)).toHaveLength(0);
    expect(await tx.update(invoices).set({ notes: "x" }).where(eq(invoices.id, invoiceA)).returning()).toHaveLength(0);
    expect(await tx.delete(invoices).where(eq(invoices.id, invoiceA)).returning()).toHaveLength(0);
    expect(await tx.select().from(organizations)).toHaveLength(1);
  });
});
it("não se escreve em nome de outra organização", async () => {
  await expect(withOrg(s.db, b, (tx) => tx.insert(suppliers).values({ orgId: s.a, name: "intruso" }))).rejects.toThrow();
});
it("não se aponta para um fornecedor de outra organização", async () => {
  await expect(withOrg(s.db, b, (tx) => tx.insert(invoices).values({ orgId: b, supplierId: supplierA, source: "manual" }))).rejects.toThrow();
});
it("sem organização definida não há dados, e as tabelas de login estão vedadas", async () => {
  await s.db.transaction(async (tx) => {
    await tx.execute(sql`set local role comanda_app`);
    expect(await tx.select().from(invoices)).toHaveLength(0);
  });
  await expect(s.inA((tx) => tx.execute(sql`select * from "user"`))).rejects.toThrow();
});

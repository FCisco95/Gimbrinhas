import { randomUUID } from "node:crypto";
import { openPglite, withOrg, type Db, type Tx } from "@/db/client";
import type { InvoiceInput, LineInput } from "@/domain/invoice-input";
import { createOrganization } from "@/server/organizations";

let shared: Promise<Db> | undefined;
/** Uma base por ficheiro de teste (arrancar o PGlite é lento) e uma organização nova por chamada. */
export async function setup() {
  const db = await (shared ??= openPglite());
  const org = async (name = "Teste") => (await createOrganization(db, null, name, randomUUID())).id;
  const a = await org();
  return { db, a, org, inA: <T>(fn: (tx: Tx) => Promise<T>) => withOrg(db, a, fn) };
}
export type Setup = Awaited<ReturnType<typeof setup>>;
export type { Db };

export const line = (over: Partial<LineInput> = {}): LineInput => ({
  description: "TOMATE", quantity: 2, unit: "CX", netCents: 1200, vatRate: 6,
  item: { kind: "new", name: "Tomate", baseUnit: "kg", factor: 6 }, ...over,
});
export const input = (over: Partial<InvoiceInput> = {}): InvoiceInput => ({
  supplier: { kind: "new", name: "Horta", nif: "500000018" }, docType: "FT", number: "FT 1/1", issueDate: "2026-12-01", dueDate: null,
  categoryId: null, locationId: null, creditedInvoiceId: null, netCents: 1200, vatCents: 72, totalCents: 1272, notes: null, lines: [line()], ...over,
});

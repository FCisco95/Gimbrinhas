import "server-only";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { InvoiceForm, ItemOption, KnownItem, PastPrice, SupplierOption } from "@/components/invoice/logic";
import { centsText, numberText } from "@/components/invoice/logic";
import type { Tx } from "@/db/client";
import { categories, invoiceLines, invoices, items, locations, supplierItems, suppliers } from "@/db/schema";
import { addMonths, todayInLisbon } from "@/domain/dates";
import { purchaseHistory } from "@/server/queries";

export type FormOptions = {
  suppliers: SupplierOption[];
  categories: { id: string; name: string }[];
  locations: { id: string; name: string }[];
  items: ItemOption[];
  known: KnownItem[];
  history: PastPrice[];
  creditable: { id: string; supplierId: string | null; number: string | null; issueDate: string | null; totalCents: number }[];
};

export async function formOptions(tx: Tx): Promise<FormOptions> {
  const purchases = await purchaseHistory(tx, { from: addMonths(todayInLisbon(), -24) });
  return {
    suppliers: await tx.select({
      id: suppliers.id, name: suppliers.name, nif: suppliers.nif,
      renamable: sql<boolean>`not exists (select 1 from invoices i where i.supplier_id = "suppliers"."id" and i.status = 'confirmed')`,
    }).from(suppliers).orderBy(asc(suppliers.name)),
    categories: await tx.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.name)),
    locations: await tx.select({ id: locations.id, name: locations.name }).from(locations).orderBy(asc(locations.name)),
    items: await tx.select({ id: items.id, name: items.name, baseUnit: items.baseUnit }).from(items).orderBy(asc(items.name)),
    known: await tx.select({
      supplierId: supplierItems.supplierId, descriptionKey: supplierItems.descriptionKey, unitKey: supplierItems.unitKey,
      itemId: supplierItems.itemId, factor: supplierItems.factor,
    }).from(supplierItems),
    history: purchases.map((p) => ({ supplierId: p.supplier_id, itemId: p.item_id, date: p.date, price: p.unit_price })),
    creditable: await tx.select({
      id: invoices.id, supplierId: invoices.supplierId, number: invoices.number, issueDate: invoices.issueDate, totalCents: invoices.totalCents,
    }).from(invoices).where(and(eq(invoices.status, "confirmed"), ne(invoices.docType, "NC"))).orderBy(desc(invoices.issueDate)).limit(500),
  };
}

export async function invoiceLinesOf(tx: Tx, id: string) {
  return tx.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, id)).orderBy(asc(invoiceLines.position));
}

export function toForm(inv: typeof invoices.$inferSelect, lines: (typeof invoiceLines.$inferSelect)[]): InvoiceForm {
  // Zero numa fatura acabada de ler quer dizer "não lido": o campo fica vazio.
  const amount = (c: number) => (inv.totalCents || c ? centsText(c) : "");
  // As sugestões seguem a ordem das linhas lidas: se o número mudou, já não se sabe a qual pertencem.
  const packs = inv.extraction?.packaging?.length === lines.length ? inv.extraction.packaging : [];
  return {
    supplierId: inv.supplierId ?? "", supplierName: "", supplierNif: "", docType: inv.docType, number: inv.number ?? "",
    issueDate: inv.issueDate ?? "", dueDate: inv.dueDate ?? "", categoryId: inv.categoryId ?? "", locationId: inv.locationId ?? "",
    creditedInvoiceId: inv.creditedInvoiceId ?? "", net: amount(inv.netCents), vat: amount(inv.vatCents), total: amount(inv.totalCents),
    notes: inv.notes ?? "",
    lines: lines.map((l, i) => ({
      key: l.id, description: l.description, quantity: numberText(l.quantity), unit: l.unit, net: centsText(l.netCents),
      vatRate: l.vatRate === null ? "" : numberText(l.vatRate), item: l.itemId ?? "", newName: "", baseUnit: packs[i]?.baseUnit ?? "kg", packaging: l.itemId ? null : packs[i] ?? null,
      factor: l.factor === null ? "" : numberText(l.factor),
    })),
  };
}

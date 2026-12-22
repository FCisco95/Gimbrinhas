import { and, asc, between, eq, sql } from "drizzle-orm";
import JSZip from "jszip";
import type { Tx } from "@/db/client";
import { categories, documents, invoices, payments, suppliers } from "@/db/schema";
import { exportPath, summaryCsv, type ExportRow } from "@/domain/csv";

const period = (from: string, to: string) => and(eq(invoices.status, "confirmed"), between(invoices.issueDate, from, to));

/** Quantas faturas entram no período e quantas não têm ficheiro (DR = despesa recorrente, nunca tem). */
export async function exportSummary(tx: Tx, from: string, to: string) {
  const [r] = await tx.select({
    count: sql<number>`count(*)::int`,
    noFile: sql<number>`count(*) filter (where ${invoices.documentId} is null)::int`,
    recurringNoFile: sql<number>`count(*) filter (where ${invoices.documentId} is null and ${invoices.docType} = 'DR')::int`,
  }).from(invoices).where(period(from, to));
  return r;
}

export async function buildExport(tx: Tx, from: string, to: string): Promise<Uint8Array> {
  const list = await tx.select({
    issueDate: invoices.issueDate, supplier: suppliers.name, nif: suppliers.nif, docType: invoices.docType, number: invoices.number,
    category: categories.name, netCents: invoices.netCents, vatCents: invoices.vatCents, totalCents: invoices.totalCents,
    paidCents: sql<number>`coalesce((select sum(p.amount_cents) from ${payments} p where p.invoice_id = "invoices"."id"), 0)::int`,
    documentId: invoices.documentId,
  }).from(invoices)
    .leftJoin(suppliers, eq(suppliers.id, invoices.supplierId))
    .leftJoin(categories, eq(categories.id, invoices.categoryId))
    .where(period(from, to)).orderBy(asc(invoices.issueDate), asc(suppliers.name), asc(invoices.number));

  const zip = new JSZip();
  const taken = new Set<string>();
  const rows: ExportRow[] = [];
  for (const { documentId, ...r } of list) {
    const row: ExportRow = { ...r, issueDate: r.issueDate!, file: null };
    // Um ficheiro de cada vez: nunca vêm todos da base de dados na mesma resposta.
    if (documentId) {
      const [doc] = await tx.select({ bytes: documents.bytes, mime: documents.mime }).from(documents).where(eq(documents.id, documentId));
      if (doc) {
        row.file = exportPath(taken, { ...row, mime: doc.mime });
        zip.file(row.file, doc.bytes);
      }
    }
    rows.push(row);
  }
  zip.file("resumo.csv", summaryCsv(rows));
  return zip.generateAsync({ type: "uint8array", compression: "STORE" });
}

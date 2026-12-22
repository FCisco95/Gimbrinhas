import { and, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { documents, invoiceLines, invoices, items, payments, supplierItems, suppliers, type ExtractionInfo } from "@/db/schema";
import { addDays } from "@/domain/dates";
import { duplicateReason, isStrongDuplicate, type DuplicateReason } from "@/domain/duplicates";
import type { InvoiceInput, LineInput, PaymentInput } from "@/domain/invoice-input";
import { normalizeDocNumber, normalizeKey } from "@/domain/text";
import { UserError } from "./errors";

/*
 * Todas as escritas em faturas passam por aqui. As funções recebem uma transação já limitada
 * à organização (withOrg); as regras de dinheiro estão neste ficheiro e testadas em tests/.
 */

type Invoice = typeof invoices.$inferSelect;
type Source = Invoice["source"];
/** Pagas no ato: ao confirmar, fica logo registado o pagamento. */
const PAID_ON_ISSUE = ["FS", "FR"];

async function lockInvoice(tx: Tx, id: string): Promise<Invoice> {
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, id)).for("update");
  if (!inv) throw new UserError("Esta fatura já não existe.");
  return inv;
}

async function resolveSupplier(tx: Tx, orgId: string, s: InvoiceInput["supplier"]): Promise<string | null> {
  if (s.kind === "none") return null;
  if (s.kind === "existing") return s.supplierId;
  if (s.nif) {
    const [found] = await tx.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.nif, s.nif));
    if (found) return found.id;
  }
  const [created] = await tx.insert(suppliers).values({ orgId, name: s.name, nif: s.nif }).returning({ id: suppliers.id });
  return created.id;
}

async function resolveItem(tx: Tx, orgId: string, i: LineInput["item"]) {
  if (i.kind === "none") return { itemId: null, factor: null };
  if (i.kind === "existing") return { itemId: i.itemId, factor: i.factor };
  const [found] = await tx.select().from(items).where(eq(items.name, i.name));
  if (found) {
    if (found.baseUnit !== i.baseUnit) throw new UserError(`O artigo "${i.name}" já existe e mede-se em ${found.baseUnit}.`);
    return { itemId: found.id, factor: i.factor };
  }
  const [created] = await tx.insert(items).values({ orgId, name: i.name, baseUnit: i.baseUnit }).returning();
  return { itemId: created.id, factor: i.factor };
}

async function writeLines(tx: Tx, orgId: string, invoiceId: string, lines: LineInput[]) {
  await tx.delete(invoiceLines).where(eq(invoiceLines.invoiceId, invoiceId));
  for (const [position, l] of lines.entries()) {
    await tx.insert(invoiceLines).values({
      orgId, invoiceId, position, description: l.description, quantity: l.quantity, unit: l.unit,
      netCents: l.netCents, vatRate: l.vatRate, ...(await resolveItem(tx, orgId, l.item)),
    });
  }
}

export type DraftMeta = { id?: string; source: Source; documentId?: string; atcud?: string | null; qrRaw?: string | null; extraction?: ExtractionInfo; recurringId?: string };

/** Cria uma fatura por rever. Não conta para totais nem preços até ser confirmada. */
export async function createDraft(tx: Tx, orgId: string, input: InvoiceInput, meta: DraftMeta): Promise<string> {
  const [row] = await tx.insert(invoices).values({ orgId, ...(await header(tx, orgId, input)), ...meta }).returning({ id: invoices.id });
  await writeLines(tx, orgId, row.id, input.lines);
  return row.id;
}

async function header(tx: Tx, orgId: string, input: InvoiceInput) {
  const supplierId = await resolveSupplier(tx, orgId, input.supplier);
  let { dueDate, categoryId } = input;
  if (supplierId && (!dueDate || !categoryId)) {
    const [s] = await tx.select().from(suppliers).where(eq(suppliers.id, supplierId));
    if (!s) throw new UserError("Esse fornecedor já não existe.");
    dueDate ??= input.issueDate && !PAID_ON_ISSUE.includes(input.docType) ? addDays(input.issueDate, s.paymentTermsDays) : input.issueDate;
    categoryId ??= s.categoryId;
  }
  return {
    supplierId, dueDate, categoryId, docType: input.docType, number: input.number || null,
    numberKey: input.number ? normalizeDocNumber(input.number) : null, issueDate: input.issueDate,
    locationId: input.locationId, creditedInvoiceId: input.docType === "NC" ? input.creditedInvoiceId : null,
    netCents: input.netCents, vatCents: input.vatCents, totalCents: input.totalCents, notes: input.notes,
  };
}

export async function saveDraft(tx: Tx, orgId: string, id: string, input: InvoiceInput) {
  const inv = await lockInvoice(tx, id);
  if (inv.status !== "review") throw new UserError("Só se podem editar faturas por rever.");
  await tx.update(invoices).set(await header(tx, orgId, input)).where(eq(invoices.id, id));
  await writeLines(tx, orgId, id, input.lines);
}

export type DuplicateMatch = { reason: DuplicateReason; invoice: Pick<Invoice, "id" | "number" | "issueDate" | "totalCents" | "status" | "documentId"> };
export async function findDuplicates(tx: Tx, id: string): Promise<DuplicateMatch[]> {
  const probe = {
    id: invoices.id, supplierId: invoices.supplierId, docType: invoices.docType, numberKey: invoices.numberKey, atcud: invoices.atcud,
    totalCents: invoices.totalCents, issueDate: invoices.issueDate, recurringId: invoices.recurringId, sha256: documents.sha256,
    number: invoices.number, status: invoices.status, documentId: invoices.documentId,
  };
  const base = () => tx.select(probe).from(invoices).leftJoin(documents, eq(documents.id, invoices.documentId));
  const [me] = await base().where(eq(invoices.id, id));
  if (!me) return [];
  const others = await base().where(sql`${invoices.id} <> ${id} and ${invoices.status} <> 'void' and (${invoices.supplierId} = ${me.supplierId} or ${documents.sha256} = ${me.sha256})`);
  return others.flatMap((o) => {
    const reason = duplicateReason(me, o);
    return reason ? [{ reason, invoice: { id: o.id, number: o.number, issueDate: o.issueDate, totalCents: o.totalCents, status: o.status, documentId: o.documentId } }] : [];
  }).sort((a, b) => Number(isStrongDuplicate(b.reason)) - Number(isStrongDuplicate(a.reason)));
}

/**
 * Confirma: a partir daqui a fatura conta para dívida, despesa e preços.
 * `acceptDuplicate` só dispensa as suspeitas; o mesmo número do mesmo fornecedor nunca passa.
 */
export async function confirmInvoice(tx: Tx, orgId: string, id: string, opts: { acceptDuplicate?: boolean } = {}) {
  const inv = await lockInvoice(tx, id);
  if (inv.status !== "review") throw new UserError("Esta fatura já não está por rever.");
  if (!inv.supplierId) throw new UserError("Escolhe o fornecedor.");
  if (!inv.issueDate) throw new UserError("Falta a data da fatura.");
  if (!inv.numberKey && inv.docType !== "DR") throw new UserError("Falta o número da fatura.");
  if (inv.totalCents <= 0) throw new UserError("O total tem de ser maior do que zero.");
  if (Math.abs(inv.netCents + inv.vatCents - inv.totalCents) > 1) throw new UserError("Valor sem IVA mais IVA não dá o total. Revê os três valores.");
  if (inv.dueDate && inv.dueDate < inv.issueDate) throw new UserError("O vencimento não pode ser antes da data da fatura.");

  const dups = (await findDuplicates(tx, id)).filter((d) => d.invoice.status === "confirmed");
  if (dups.some((d) => d.reason === "number")) throw new UserError("Esta fatura já está registada. Apaga esta ou corrige o número.");
  if (dups.length && !opts.acceptDuplicate) throw new UserError("Parece repetida. Compara com a outra e confirma que são diferentes.");

  if (inv.creditedInvoiceId) {
    const target = await lockInvoice(tx, inv.creditedInvoiceId);
    if (target.status !== "confirmed" || target.supplierId !== inv.supplierId || target.docType === "NC")
      throw new UserError("A nota de crédito tem de apontar para uma fatura confirmada do mesmo fornecedor.");
  }

  await tx.update(invoices).set({ status: "confirmed", confirmedAt: new Date() }).where(eq(invoices.id, id));
  if (PAID_ON_ISSUE.includes(inv.docType))
    await tx.insert(payments).values({ orgId, invoiceId: id, amountCents: inv.totalCents, paidOn: inv.issueDate, method: "other" });

  // Aprende a correspondência descrição → artigo para a próxima fatura deste fornecedor.
  const lines = await tx.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, id));
  for (const l of lines) {
    if (!l.itemId || !l.factor) continue;
    await tx.insert(supplierItems)
      .values({ orgId, supplierId: inv.supplierId, descriptionKey: normalizeKey(l.description), unitKey: normalizeKey(l.unit), itemId: l.itemId, factor: l.factor })
      .onConflictDoUpdate({ target: [supplierItems.orgId, supplierItems.supplierId, supplierItems.descriptionKey, supplierItems.unitKey], set: { itemId: l.itemId, factor: l.factor } });
  }
}

/** Artigo já conhecido para cada linha deste fornecedor (null = nunca visto). */
export async function matchKnownItems(tx: Tx, supplierId: string, lines: { description: string; unit: string }[]) {
  if (!lines.length) return [];
  const known = await tx.select().from(supplierItems)
    .where(and(eq(supplierItems.supplierId, supplierId), inArray(supplierItems.descriptionKey, lines.map((l) => normalizeKey(l.description)))));
  return lines.map((l) => known.find((k) => k.descriptionKey === normalizeKey(l.description) && k.unitKey === normalizeKey(l.unit)) ?? null);
}

/** Apaga uma fatura por rever e o ficheiro, se mais nenhuma fatura o usar. */
export async function deleteDraft(tx: Tx, id: string) {
  const inv = await lockInvoice(tx, id);
  if (inv.status !== "review") throw new UserError("Uma fatura confirmada não se apaga: anula-se.");
  await tx.delete(invoices).where(eq(invoices.id, id));
  if (inv.documentId) {
    const used = await tx.select({ id: invoices.id }).from(invoices).where(eq(invoices.documentId, inv.documentId)).limit(1);
    if (!used.length) await tx.delete(documents).where(eq(documents.id, inv.documentId));
  }
}

export async function voidInvoice(tx: Tx, id: string) {
  const inv = await lockInvoice(tx, id);
  if (inv.status !== "confirmed") throw new UserError("Só se anulam faturas confirmadas.");
  const credits = await tx.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.creditedInvoiceId, id), eq(invoices.status, "confirmed"))).limit(1);
  if (credits.length) throw new UserError("Tem uma nota de crédito associada. Anula primeiro a nota de crédito.");
  if (!PAID_ON_ISSUE.includes(inv.docType)) {
    const paid = await tx.select({ id: payments.id }).from(payments).where(eq(payments.invoiceId, id)).limit(1);
    if (paid.length) throw new UserError("Tem pagamentos registados. Remove-os antes de anular.");
  }
  await tx.update(invoices).set({ status: "void" }).where(eq(invoices.id, id));
}

/** O que falta pagar: total menos pagamentos menos notas de crédito associadas. Nunca negativo. */
export async function outstandingCents(tx: Tx, inv: Pick<Invoice, "id" | "docType" | "status" | "totalCents">): Promise<number> {
  if (inv.status !== "confirmed" || inv.docType === "NC") return 0;
  const [p] = await tx.select({ s: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int` }).from(payments).where(eq(payments.invoiceId, inv.id));
  const [c] = await tx.select({ s: sql<number>`coalesce(sum(${invoices.totalCents}), 0)::int` }).from(invoices).where(and(eq(invoices.creditedInvoiceId, inv.id), eq(invoices.status, "confirmed")));
  return Math.max(0, inv.totalCents - p.s - c.s);
}

export async function addPayment(tx: Tx, orgId: string, invoiceId: string, input: PaymentInput) {
  const inv = await lockInvoice(tx, invoiceId);
  if (inv.status !== "confirmed" || inv.docType === "NC") throw new UserError("Só se registam pagamentos em faturas confirmadas.");
  if (input.amountCents > (await outstandingCents(tx, inv))) throw new UserError("O pagamento é maior do que o valor em dívida.");
  await tx.insert(payments).values({ orgId, invoiceId, ...input });
}
export async function removePayment(tx: Tx, paymentId: string) {
  await tx.delete(payments).where(eq(payments.id, paymentId));
}

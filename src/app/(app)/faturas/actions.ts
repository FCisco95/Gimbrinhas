"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { invoices, suppliers } from "@/db/schema";
import { invoiceInput, paymentInput, type InvoiceInput, type PaymentInput } from "@/domain/invoice-input";
import type { ActionResult } from "@/lib/action";
import type { Tx } from "@/db/client";
import { act } from "@/server/action";
import { addPayment, confirmInvoice, createDraft, deleteDraft, findDuplicates, removePayment, saveDraft, voidInvoice } from "@/server/invoices";

const uuid = z.uuid("Pedido inválido.");
/** O contador de faturas por rever está na navegação: revalida tudo. */
const refreshAll = () => revalidatePath("/", "layout");

const supplierName = z.string().trim().min(1, "Escreve o nome do fornecedor.").max(120).nullable();

/** Corrige o nome de um fornecedor criado na leitura. Com faturas confirmadas, já não se muda aqui. */
async function renameSupplier(tx: Tx, input: InvoiceInput, name: string | null) {
  if (!name || input.supplier.kind !== "existing") return;
  const { supplierId } = input.supplier;
  const used = await tx.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.supplierId, supplierId), eq(invoices.status, "confirmed"))).limit(1);
  if (!used.length) await tx.update(suppliers).set({ name }).where(eq(suppliers.id, supplierId));
}

/**
 * Se parecer repetida e a pessoa ainda não o aceitou, não confirma mas guarda:
 * o ecrã da fatura mostra então a comparação.
 */
async function confirmUnlessDuplicate(tx: Tx, orgId: string, id: string, acceptDuplicate: boolean) {
  const dups = (await findDuplicates(tx, id)).filter((d) => d.invoice.status === "confirmed");
  if (dups.length && (!acceptDuplicate || dups.some((d) => d.reason === "number"))) return false;
  await confirmInvoice(tx, orgId, id, { acceptDuplicate });
  return true;
}

export async function confirmAction(id: string, input: InvoiceInput, acceptDuplicate: boolean, newName: string | null = null): Promise<ActionResult<"duplicate">> {
  const r = await act(async (tx, ctx) => {
    const invoiceId = uuid.parse(id);
    const data = invoiceInput.parse(input);
    await saveDraft(tx, ctx.orgId, invoiceId, data);
    await renameSupplier(tx, data, supplierName.parse(newName));
    return confirmUnlessDuplicate(tx, ctx.orgId, invoiceId, z.boolean().parse(acceptDuplicate));
  });
  if (!r.ok) return r;
  refreshAll();
  if (!r.data) return { ok: true, data: "duplicate" };
  redirect(`/faturas/${id}?confirmada=1`);
}

export async function saveAction(id: string, input: InvoiceInput, newName: string | null = null): Promise<ActionResult> {
  const r = await act(async (tx, ctx) => { const data = invoiceInput.parse(input); await saveDraft(tx, ctx.orgId, uuid.parse(id), data); await renameSupplier(tx, data, supplierName.parse(newName)); return undefined; });
  if (!r.ok) return r;
  refreshAll();
  redirect("/faturas?estado=por-rever");
}

export async function createAction(input: InvoiceInput, confirm: boolean): Promise<ActionResult> {
  const r = await act(async (tx, ctx) => {
    const id = await createDraft(tx, ctx.orgId, invoiceInput.parse(input), { source: "manual" });
    const confirmed = z.boolean().parse(confirm) ? await confirmUnlessDuplicate(tx, ctx.orgId, id, false) : false;
    return { id, confirmed };
  });
  if (!r.ok) return r;
  refreshAll();
  if (r.data.confirmed) redirect(`/faturas/${r.data.id}?confirmada=1`);
  redirect(confirm ? `/faturas/${r.data.id}` : "/faturas?estado=por-rever");
}

export async function deleteAction(id: string): Promise<ActionResult> {
  const r = await act(async (tx) => { await deleteDraft(tx, uuid.parse(id)); return undefined; });
  if (!r.ok) return r;
  refreshAll();
  redirect("/faturas?estado=por-rever");
}

export async function voidAction(id: string): Promise<ActionResult> {
  const r = await act(async (tx) => { await voidInvoice(tx, uuid.parse(id)); return undefined; });
  if (r.ok) refreshAll();
  return r;
}

export async function addPaymentAction(invoiceId: string, input: PaymentInput): Promise<ActionResult> {
  const r = await act(async (tx, ctx) => { await addPayment(tx, ctx.orgId, uuid.parse(invoiceId), paymentInput.parse(input)); return undefined; });
  if (r.ok) refreshAll();
  return r;
}

export async function removePaymentAction(paymentId: string): Promise<ActionResult> {
  const r = await act(async (tx) => { await removePayment(tx, uuid.parse(paymentId)); return undefined; });
  if (r.ok) refreshAll();
  return r;
}

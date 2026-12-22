import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { invoices, items, payments, recurringExpenses, suppliers } from "@/db/schema";
import { addPayment, confirmInvoice, createDraft, findDuplicates, matchKnownItems, outstandingCents, saveDraft, voidInvoice } from "@/server/invoices";
import { listInvoices, listItems, listSuppliers, priceRises, purchaseHistory, totals } from "@/server/queries";
import { generateRecurring } from "@/server/recurring";
import type { InvoiceInput } from "@/domain/invoice-input";
import { input, line, setup, type Setup } from "./helpers";

let s: Setup;
beforeEach(async () => { s = await setup(); });
const make = (over: Partial<InvoiceInput> = {}, confirm = true) => s.inA(async (tx) => {
  const id = await createDraft(tx, s.a, input(over), { source: "manual" });
  if (confirm) await confirmInvoice(tx, s.a, id);
  return id;
});
const owed = (id: string) => s.inA(async (tx) => outstandingCents(tx, (await tx.select().from(invoices).where(eq(invoices.id, id)))[0]));
const period = { from: "2026-12-01", to: "2026-12-31", prevFrom: "2026-11-01", prevTo: "2026-11-30", today: "2027-01-15" };

describe("confirmar", () => {
  it("por rever não conta; confirmada conta e vence pelo prazo do fornecedor", async () => {
    const id = await make({}, false);
    expect((await s.inA((tx) => totals(tx, period))).spent_cents).toBe(0);
    await s.inA((tx) => confirmInvoice(tx, s.a, id));
    const t = await s.inA((tx) => totals(tx, period));
    expect(t).toMatchObject({ spent_cents: 1272, owed_cents: 1272, overdue_cents: 1272, review_count: 0 });
    expect((await s.inA((tx) => listInvoices(tx, { today: period.today })))[0].due_date).toBe("2026-12-31");
  });
  it.each<[string, Partial<InvoiceInput>, RegExp]>([
    ["sem fornecedor", { supplier: { kind: "none" } }, /fornecedor/], ["sem data", { issueDate: null }, /data/],
    ["sem número", { number: null }, /número/], ["total errado", { totalCents: 1300 }, /não dá o total/],
  ])("recusa %s", async (_, over, msg) => { await expect(make(over)).rejects.toThrow(msg); });
  it("o mesmo número nunca passa, nem com autorização", async () => {
    await make();
    const id = await make({ number: "ft1-1", supplier: { kind: "new", name: "Outra grafia", nif: "500000018" } }, false);
    expect((await s.inA((tx) => findDuplicates(tx, id)))[0].reason).toBe("number");
    await expect(s.inA((tx) => confirmInvoice(tx, s.a, id, { acceptDuplicate: true }))).rejects.toThrow(/já está registada/);
  });
  it("mesmo valor em dias próximos pede confirmação", async () => {
    await make();
    const id = await make({ number: "FT 1/2", issueDate: "2026-12-02" }, false);
    await expect(s.inA((tx) => confirmInvoice(tx, s.a, id))).rejects.toThrow(/Parece repetida/);
    await s.inA((tx) => confirmInvoice(tx, s.a, id, { acceptDuplicate: true }));
  });
  it("confirmada já não se edita", async () => {
    const id = await make();
    await expect(s.inA((tx) => saveDraft(tx, s.a, id, input()))).rejects.toThrow(/por rever/);
  });
  it("fatura-recibo fica paga", async () => { expect(await owed(await make({ docType: "FR" }))).toBe(0); });
});

describe("dívida", () => {
  it("pagamentos e notas de crédito descontam; não se paga a mais", async () => {
    const id = await make();
    await s.inA((tx) => addPayment(tx, s.a, id, { amountCents: 500, paidOn: "2026-12-05", method: "cash" }));
    await make({ docType: "NC", number: "NC 1", creditedInvoiceId: id, netCents: 200, vatCents: 12, totalCents: 212, lines: [] });
    expect(await owed(id)).toBe(560);
    await expect(s.inA((tx) => addPayment(tx, s.a, id, { amountCents: 561, paidOn: "2026-12-05", method: "cash" }))).rejects.toThrow(/maior/);
    const [sup] = await s.inA((tx) => listSuppliers(tx, period.today));
    expect(sup).toMatchObject({ owed_cents: 560, spent_12m_cents: 1060, invoice_count: 2 });
    await expect(s.inA((tx) => voidInvoice(tx, id))).rejects.toThrow(/nota de crédito/);
  });
  it("nota de crédito solta fica a favor no saldo do fornecedor", async () => {
    await make({ docType: "NC", number: "NC 1", lines: [] });
    expect((await s.inA((tx) => listSuppliers(tx, period.today)))[0].owed_cents).toBe(-1272);
    expect((await s.inA((tx) => totals(tx, period))).loose_credit_cents).toBe(1272);
  });
  it("crédito acima da dívida aparece como crédito por usar", async () => {
    const id = await make();
    await s.inA((tx) => addPayment(tx, s.a, id, { amountCents: 1272, paidOn: "2026-12-05", method: "cash" }));
    await make({ docType: "NC", number: "NC 1", creditedInvoiceId: id, netCents: 600, vatCents: 36, totalCents: 636, lines: [] });
    expect(await s.inA((tx) => totals(tx, period))).toMatchObject({ owed_cents: 0, loose_credit_cents: 636 });
  });
  it("nota de crédito não aponta para fatura de outro fornecedor", async () => {
    const id = await make();
    await expect(make({ docType: "NC", number: "NC 1", creditedInvoiceId: id, supplier: { kind: "new", name: "Outro", nif: null }, lines: [] })).rejects.toThrow(/mesmo fornecedor/);
  });
  it("fatura-recibo anulada deixa de contar", async () => {
    const id = await make({ docType: "FR" });
    await s.inA((tx) => voidInvoice(tx, id));
    expect((await s.inA((tx) => listSuppliers(tx, period.today)))[0]).toMatchObject({ owed_cents: 0, spent_12m_cents: 0 });
    expect(await s.inA((tx) => tx.select().from(payments))).toHaveLength(1);
  });
});

describe("preços", () => {
  it("deteta a subida por unidade base, mesmo com embalagens diferentes", async () => {
    await make(); // 2 cx x 6 kg = 12 kg por 12,00 → 1,00/kg
    const supplier = { kind: "existing" as const, supplierId: (await s.inA((tx) => tx.select().from(suppliers)))[0].id };
    const [tomate] = await s.inA((tx) => tx.select().from(items));
    const id2 = await make({ supplier, number: "FT 2", issueDate: "2026-12-08", netCents: 1100, vatCents: 66, totalCents: 1166,
      lines: [line({ quantity: 10, unit: "KG", netCents: 1100, item: { kind: "existing", itemId: tomate.id, factor: 1 } })] });
    const rises = await s.inA((tx) => priceRises(tx, { from: "2026-12-01", minPct: 3 }));
    expect(rises).toHaveLength(1);
    expect(rises[0]).toMatchObject({ invoice_id: id2, previous_date: "2026-12-01" });
    expect(rises[0].change_pct).toBeCloseTo(10);
    expect(await s.inA((tx) => priceRises(tx, { from: "2026-12-01", minPct: 10.01 }))).toHaveLength(0);
    const [row] = await s.inA((tx) => listItems(tx, "2026-01-01"));
    expect(row.avg_price).toBeCloseTo(23 / 22); // ponderada pela quantidade, não 1,05
    expect(row.last_price).toBeCloseTo(1.1);
  });
  it("o mesmo artigo em duas linhas da mesma fatura não é uma subida", async () => {
    await make({ lines: [line({ netCents: 600 }), line({ netCents: 1200 })] });
    expect(await s.inA((tx) => priceRises(tx, { from: "2026-01-01", minPct: 3 }))).toEqual([]);
  });
  it("ofertas não estragam o preço", async () => {
    await make({ lines: [line(), line({ netCents: 0 })] });
    expect(await s.inA((tx) => purchaseHistory(tx, {}))).toHaveLength(1);
  });
  it("aprende a correspondência ao confirmar", async () => {
    await make();
    const [sup] = await s.inA((tx) => tx.select().from(suppliers));
    const m = await s.inA((tx) => matchKnownItems(tx, sup.id, [{ description: "Tomate", unit: "cx" }, { description: "Tomate", unit: "KG" }]));
    expect(m[0]?.factor).toBe(6);
    expect(m[1]).toBeNull();
  });
});

it("recorrente anulada pode ser lançada outra vez na mesma data", async () => {
  await make();
  const list = await s.inA(async (tx) => {
    const [sup] = await tx.select().from(suppliers);
    const [r] = await tx.insert(recurringExpenses).values({ orgId: s.a, supplierId: sup.id, description: "Renda", netCents: 95000, frequency: "monthly", dayOfMonth: 1, nextDate: "2026-12-01" }).returning();
    await generateRecurring(tx, s.a, "2026-12-02");
    const [first] = await tx.select().from(invoices).where(eq(invoices.recurringId, r.id));
    await voidInvoice(tx, first.id);
    await tx.update(recurringExpenses).set({ netCents: 100000, nextDate: "2026-12-01" }).where(eq(recurringExpenses.id, r.id));
    expect(await generateRecurring(tx, s.a, "2026-12-02")).toBe(1);
    return tx.select().from(invoices).where(eq(invoices.recurringId, r.id));
  });
  expect(list.map((i) => [i.status, i.totalCents]).sort()).toEqual([["confirmed", 100000], ["void", 95000]]);
});

it("débito direto nasce pago", async () => {
  await make();
  const sup = (await s.inA((tx) => tx.select().from(suppliers)))[0].id;
  await s.inA((tx) => tx.insert(recurringExpenses).values({ orgId: s.a, supplierId: sup, description: "Luz", netCents: 100, vatCents: 23, frequency: "monthly", dayOfMonth: 1, nextDate: "2026-12-01", autoPaid: true }));
  await s.inA((tx) => generateRecurring(tx, s.a, "2026-12-02"));
  expect((await s.inA((tx) => totals(tx, period))).owed_cents).toBe(1272);
});

it("recorrentes: gera os meses em falta uma só vez, respeitando meses curtos", async () => {
  await make();
  const n = await s.inA(async (tx) => {
    const [sup] = await tx.select().from(suppliers);
    await tx.insert(recurringExpenses).values({ orgId: s.a, supplierId: sup.id, description: "Renda", netCents: 90000, frequency: "monthly", dayOfMonth: 31, nextDate: "2026-12-31" });
    return generateRecurring(tx, s.a, "2027-03-01");
  });
  expect(n).toBe(3);
  expect(await s.inA((tx) => generateRecurring(tx, s.a, "2027-03-01"))).toBe(0);
  const dates = (await s.inA((tx) => listInvoices(tx, { today: "2027-03-01" }))).filter((i) => i.doc_type === "DR").map((i) => i.issue_date);
  expect(dates).toEqual(["2027-02-28", "2027-01-31", "2026-12-31"]);
});

import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { isReadOnlyDemo, withOrg, type Db } from "@/db/client";
import { categories, invoiceLines, invoices, items, locations, organizations, payments, recurringExpenses, supplierItems, suppliers } from "@/db/schema";
import { addDays, addMonths, todayInLisbon } from "@/domain/dates";
import { toCents } from "@/domain/money";
import { normalizeDocNumber, normalizeKey } from "@/domain/text";
import { ingestDocument } from "./intake";
import { createOrganization } from "./organizations";
import { loadSample, SAMPLE_IDS, type SampleId } from "./samples";

/* Restaurante, fornecedores, NIFs e preços inventados. Qualquer semelhança é coincidência. */

/** Organização única da demonstração só de consulta. */
export const SHARED_DEMO_ORG = "00000000-0000-4000-8000-00000000de30";
export const sampleInvoiceId = (orgId: string, id: SampleId) => stableId(orgId, `sample:${id}`);

const MAX_DEMO_ORGS = 40;
const pending = new Map<string, Promise<void>>();

/** Garante que o visitante da demonstração tem o seu restaurante fictício (dura enquanto a instância viver). */
export async function ensureDemoOrg(db: Db, orgId: string) {
  let job = pending.get(orgId);
  if (!job) {
    // Só junta pedidos simultâneos. Depois volta a verificar: a organização pode ter sido despejada.
    job = seedDemo(db, orgId).finally(() => pending.delete(orgId));
    pending.set(orgId, job);
  }
  await job;
}

/** Ids iguais em todas as instâncias: um link aberto noutra instância continua a existir. */
function stableId(orgId: string, key: string) {
  const h = createHash("sha256").update(`${orgId}:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

type Unit = "kg" | "l" | "un";
const SUPPLIERS = [
  { key: "horta", name: "Horta do Vale (exemplo)", nif: "500000018", terms: 15, cat: "Alimentação" },
  { key: "talho", name: "Carnes da Lezíria (exemplo)", nif: "500000026", terms: 30, cat: "Alimentação" },
  { key: "peixe", name: "Peixe do Dia (exemplo)", nif: "500000034", terms: 8, cat: "Alimentação" },
  { key: "bebidas", name: "Garrafeira do Rossio (exemplo)", nif: "500000042", terms: 30, cat: "Bebidas" },
  { key: "mercearia", name: "Armazéns Trindade (exemplo)", nif: "500000050", terms: 30, cat: "Alimentação" },
  { key: "renda", name: "Imobiliária da Praça (exemplo)", nif: "500000069", terms: 0, cat: "Rendas e espaço" },
  { key: "energia", name: "Energia Clara (exemplo)", nif: "500000077", terms: 20, cat: "Energia e água" },
] as const;
type SupplierKey = (typeof SUPPLIERS)[number]["key"];

/** Artigo, unidade base, IVA, como vem escrito na fatura, unidade faturada, fator e preço base ao longo das entregas. */
const LINES: { s: SupplierKey; item: string; base: Unit; vat: number; desc: string; unit: string; factor: number; qty: number; prices: number[] }[] = [
  { s: "horta", item: "Tomate", base: "kg", vat: 6, desc: "TOMATE RAMA CAT I", unit: "CX", factor: 6, qty: 3, prices: [1.45, 1.45, 1.5, 1.52, 1.6, 1.72] },
  { s: "horta", item: "Batata", base: "kg", vat: 6, desc: "BATATA BRANCA SC 20KG", unit: "SC", factor: 20, qty: 2, prices: [0.68, 0.68, 0.68, 0.7, 0.7, 0.7] },
  { s: "horta", item: "Limão", base: "kg", vat: 6, desc: "LIMAO", unit: "KG", factor: 1, qty: 5, prices: [1.9, 1.85, 1.8, 1.8, 1.75, 1.7] },
  { s: "talho", item: "Frango do campo", base: "kg", vat: 6, desc: "FRANGO CAMPO INT", unit: "KG", factor: 1, qty: 20, prices: [4.2, 4.2, 4.3, 4.3, 4.3, 4.3] },
  { s: "talho", item: "Vazia maturada", base: "kg", vat: 6, desc: "VAZIA NOVILHO MATURADA", unit: "KG", factor: 1, qty: 6, prices: [21.5, 21.5, 21.9, 22.4, 22.4, 23.8] },
  { s: "peixe", item: "Polvo", base: "kg", vat: 6, desc: "POLVO T3 CONG", unit: "KG", factor: 1, qty: 8, prices: [13.2, 13.2, 13.6, 13.9, 13.9, 14.9] },
  { s: "peixe", item: "Bacalhau", base: "kg", vat: 6, desc: "BACALHAU GRAUDO DEM", unit: "KG", factor: 1, qty: 7, prices: [14.8, 14.8, 14.8, 14.6, 14.6, 14.6] },
  { s: "peixe", item: "Camarão", base: "kg", vat: 6, desc: "CAMARAO 30/40 CONG", unit: "CX", factor: 2, qty: 3, prices: [12.9, 12.9, 12.6, 12.6, 12.6, 12.6] },
  { s: "peixe", item: "Corvina", base: "kg", vat: 6, desc: "CORVINA FRESCA", unit: "KG", factor: 1, qty: 5, prices: [11.8, 11.5, 11.9, 11.6, 11.6, 11.4] },
  { s: "bebidas", item: "Vinho tinto da casa", base: "l", vat: 13, desc: "VT REGIONAL TEJO BIB 5L", unit: "UN", factor: 5, qty: 8, prices: [2.1, 2.1, 2.1, 2.1, 2.15, 2.15] },
  { s: "bebidas", item: "Água 0,75 l", base: "un", vat: 6, desc: "AGUA LISA 0.75 VD CX12", unit: "CX", factor: 12, qty: 6, prices: [0.52, 0.52, 0.52, 0.55, 0.55, 0.55] },
  { s: "mercearia", item: "Azeite virgem extra", base: "l", vat: 6, desc: "AZEITE VE GARRAFAO 5L", unit: "GF", factor: 5, qty: 4, prices: [5.6, 5.6, 5.75, 5.9, 5.9, 6.35] },
  { s: "mercearia", item: "Arroz carolino", base: "kg", vat: 6, desc: "ARROZ CAROLINO 5KG", unit: "SC", factor: 5, qty: 5, prices: [1.25, 1.25, 1.25, 1.25, 1.22, 1.22] },
];

async function seedDemo(db: Db, orgId: string) {
  const [exists] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, orgId));
  if (exists) return;
  // Memória da instância: ao passar o limite, sai a demonstração mais antiga.
  await db.execute(sql`delete from organizations where id in (select id from organizations order by created_at desc offset ${MAX_DEMO_ORGS - 1})`);
  await createOrganization(db, null, "Dados de exemplo", orgId);
  await withOrg(db, orgId, async (tx) => {
    const today = todayInLisbon();
    const cats = new Map((await tx.select().from(categories)).map((c) => [c.name, c.id]));
    await tx.update(categories).set({ monthlyBudgetCents: 260_000 }).where(eq(categories.name, "Alimentação"));
    await tx.update(categories).set({ monthlyBudgetCents: 40_000 }).where(eq(categories.name, "Bebidas"));
    const [loc] = await tx.select().from(locations);
    const sup = new Map((await tx.insert(suppliers).values(SUPPLIERS.map((s) => ({ id: stableId(orgId, s.key), orgId, name: s.name, nif: s.nif, paymentTermsDays: s.terms, categoryId: cats.get(s.cat) }))).returning())
      .map((row) => [SUPPLIERS.find((s) => s.nif === row.nif)!.key as SupplierKey, row]));
    const it = new Map((await tx.insert(items).values(LINES.map((l) => ({ id: stableId(orgId, l.item), orgId, name: l.item, baseUnit: l.base }))).returning()).map((r) => [r.name, r.id]));
    await tx.insert(supplierItems).values(LINES.map((l) => ({
      orgId, supplierId: sup.get(l.s)!.id, descriptionKey: normalizeKey(l.desc), unitKey: normalizeKey(l.unit), itemId: it.get(l.item)!, factor: l.factor,
    })));

    const invs: (typeof invoices.$inferInsert & { id: string })[] = [];
    const lines: (typeof invoiceLines.$inferInsert)[] = [];
    const pays: (typeof payments.$inferInsert)[] = [];
    const push = (key: SupplierKey, date: string, number: string, over: Partial<typeof invoices.$inferInsert> = {}, delivery?: number, qtyScale = 1) => {
      const id = stableId(orgId, `${key}:${number}`);
      const s = sup.get(key)!;
      let net = 0, vat = 0;
      if (delivery !== undefined) for (const [position, l] of LINES.filter((x) => x.s === key).entries()) {
        const quantity = Math.round(l.qty * qtyScale), cents = toCents(quantity * l.factor * l.prices[delivery]);
        net += cents; vat += Math.round((cents * l.vat) / 100);
        lines.push({ orgId, invoiceId: id, position, description: l.desc, quantity, unit: l.unit, netCents: cents, vatRate: l.vat, itemId: it.get(l.item)!, factor: l.factor });
      }
      invs.push({
        id, orgId, supplierId: s.id, categoryId: s.categoryId, locationId: loc.id, docType: "FT", number, numberKey: normalizeDocNumber(number),
        issueDate: date, dueDate: addDays(date, s.paymentTermsDays), netCents: net, vatCents: vat, totalCents: net + vat,
        status: "confirmed", confirmedAt: new Date(), source: "sample", ...over,
      });
      return invs[invs.length - 1];
    };

    for (const [k, key] of (["horta", "talho", "peixe", "bebidas", "mercearia"] as const).entries()) {
      for (let d = 0; d < 6; d++) {
        const date = addDays(today, -(5 - d) * 14 - 2 - k);
        const inv = push(key, date, `FT ${date.slice(0, 4)}/${1200 + k * 310 + d * 17}`, {}, d, [1, 1.3, 0.9, 1.2, 1, 1.1][d]);
        // As duas últimas entregas ficam por pagar; o peixe tem prazo curto e já venceu.
        if (d < 4) pays.push({ orgId, invoiceId: inv.id, amountCents: inv.totalCents!, paidOn: addDays(date, Math.min(sup.get(key)!.paymentTermsDays, 10)), method: "transfer" });
      }
    }
    const lastOf = (key: SupplierKey) => invs.filter((i) => i.supplierId === sup.get(key)!.id).at(-1)!;
    // Nota de crédito: polvo devolvido, abate à última fatura do peixe.
    push("peixe", addDays(today, -2), "NC 2026/14", { docType: "NC", creditedInvoiceId: lastOf("peixe").id, netCents: 4470, vatCents: 268, totalCents: 4738, dueDate: null });
    for (const m of [2, 1]) {
      const date = addDays(addMonths(today, -m), -3);
      const e = push("energia", date, `FT E/${8800 - m}`, { netCents: 31_240 + m * 1900, vatCents: 7185 + m * 437, totalCents: 38_425 + m * 2337 });
      pays.push({ orgId, invoiceId: e.id, amountCents: e.totalCents!, paidOn: addDays(date, 20), method: "direct_debit" });
    }
    // Por rever: a mesma fatura do talho fotografada outra vez.
    const dup = lastOf("talho");
    const again = push("talho", dup.issueDate!, dup.number!.replace(" ", "-"), {
      status: "review", confirmedAt: null, source: "photo", extraction: { header: "qr", lines: "sample", warnings: [] },
    }, 5, 1.1);
    void again;

    // As rendas já lançadas; a próxima gera-se sozinha.
    const rent = stableId(orgId, "renda");
    for (const m of [2, 1, 0]) {
      const date = addMonths(`${today.slice(0, 7)}-01`, -m);
      const r = push("renda", date, "Renda do espaço", { id: stableId(orgId, `renda:${m}`), docType: "DR", numberKey: null, source: "recurring", recurringId: rent, netCents: 95_000, totalCents: 95_000 });
      pays.push({ orgId, invoiceId: r.id, amountCents: 95_000, paidOn: date, method: "direct_debit" });
    }

    await tx.insert(recurringExpenses).values([
      { id: rent, orgId, supplierId: sup.get("renda")!.id, categoryId: cats.get("Rendas e espaço"), locationId: loc.id, description: "Renda do espaço", netCents: 95_000, vatCents: 0, frequency: "monthly", dayOfMonth: 1, nextDate: addMonths(`${today.slice(0, 7)}-01`, 1), autoPaid: true },
    ]);
    await tx.insert(invoices).values(invs);
    await tx.insert(invoiceLines).values(lines);
    await tx.insert(payments).values(pays);
  });
  if (isReadOnlyDemo()) for (const id of SAMPLE_IDS) {
    const { file, opts } = await loadSample(id);
    await ingestDocument({ db, orgId }, file, { ...opts, ids: { invoice: sampleInvoiceId(orgId, id), document: stableId(orgId, `doc:${id}`) } });
  }
}
export const SUPPLIER_NIFS_FOR_TEST = SUPPLIERS.map((s) => s.nif);

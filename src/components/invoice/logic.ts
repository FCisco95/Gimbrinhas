import { addMonths, daysBetween, isIsoDate, monthStart, addDays } from "@/domain/dates";
import type { InvoiceInput, LineInput } from "@/domain/invoice-input";
import { parseDecimal, parseEuroToCents } from "@/domain/money";
import { isValidNif } from "@/domain/nif";
import { normalizeKey } from "@/domain/text";

/* Lógica pura dos ecrãs de faturas. Sem React nem base de dados; testada em tests/review.test.ts. */

export type Unit = "kg" | "l" | "un";
export const BASE: readonly Unit[] = ["kg", "l", "un"];
export type DocType = InvoiceInput["docType"];
export const DOC_LABELS: Record<DocType, string> = {
  FT: "Fatura", FS: "Fatura simplificada", FR: "Fatura-recibo", NC: "Nota de crédito", ND: "Nota de débito", DR: "Despesa sem fatura",
};
export const METHOD_LABELS = { transfer: "Transferência", direct_debit: "Débito direto", cash: "Dinheiro", card: "Cartão", mbway: "MB WAY", other: "Outro" } as const;

export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** Cêntimos como se escreve num campo: 1234.5 € → "1234,50". */
export const centsText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
export const numberText = (n: number) => String(n).replace(".", ",");

// ── Lista ──
export function dueLabel(due: string, today: string): string {
  const d = daysBetween(today, due);
  if (d === 0) return "vence hoje";
  if (d === 1) return "vence amanhã";
  if (d === -1) return "venceu ontem";
  return d > 0 ? `vence em ${d} dias` : `venceu há ${-d} dias`;
}

/** NC subtrai. Faturas por rever só entram no total quando a lista é só delas. */
export function listTotals(rows: { status: string; doc_type: string; total_cents: number; outstanding_cents: number }[]) {
  const onlyReview = rows.every((r) => r.status === "review");
  const counted = rows.filter((r) => onlyReview || r.status !== "review");
  return {
    total: counted.reduce((a, r) => a + (r.doc_type === "NC" ? -r.total_cents : r.total_cents), 0),
    outstanding: counted.reduce((a, r) => a + r.outstanding_cents, 0),
    skippedReview: rows.length - counted.length,
  };
}

export const TABS = [
  { key: "por-rever", label: "Por rever", state: "review" },
  { key: "por-pagar", label: "Por pagar", state: "unpaid" },
  { key: "vencidas", label: "Vencidas", state: "overdue" },
  { key: "pagas", label: "Pagas", state: "paid" },
  { key: "todas", label: "Todas", state: undefined },
  { key: "anuladas", label: "Anuladas", state: "void" },
] as const;

export const PERIODS = [
  { key: "", label: "Sempre" },
  { key: "mes", label: "Este mês" },
  { key: "mes-passado", label: "Mês passado" },
  { key: "3-meses", label: "Últimos 3 meses" },
  { key: "ano", label: "Este ano" },
  { key: "datas", label: "Entre datas" },
] as const;

export function parseFilters(params: Record<string, string | string[] | undefined>, today: string) {
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string).trim() : "");
  const tab = TABS.find((t) => t.key === one("estado")) ?? TABS.find((t) => t.key === "todas")!;
  const periodo = PERIODS.find((p) => p.key === one("periodo"))?.key ?? "";
  let from: string | undefined, to: string | undefined;
  if (periodo === "mes") from = monthStart(today);
  else if (periodo === "mes-passado") { to = addDays(monthStart(today), -1); from = monthStart(to); }
  else if (periodo === "3-meses") from = addMonths(today, -3);
  else if (periodo === "ano") from = `${today.slice(0, 4)}-01-01`;
  const de = isIsoDate(one("de")) ? one("de") : "", ate = isIsoDate(one("ate")) ? one("ate") : "";
  if (periodo === "datas") { from = de || undefined; to = ate || undefined; }
  const supplierId = isUuid(one("fornecedor")) ? one("fornecedor") : "";
  const categoryId = isUuid(one("categoria")) ? one("categoria") : "";
  const search = one("q").slice(0, 100);
  return { tab, periodo, de, ate, supplierId, categoryId, search, from, to, filtered: Boolean(periodo || supplierId || categoryId || search) };
}
export type Filters = ReturnType<typeof parseFilters>;

export function filterHref(f: Filters, estado: string): string {
  const q = new URLSearchParams({ estado });
  for (const [k, v] of Object.entries({ fornecedor: f.supplierId, categoria: f.categoryId, periodo: f.periodo, de: f.periodo === "datas" ? f.de : "", ate: f.periodo === "datas" ? f.ate : "", q: f.search }))
    if (v) q.set(k, v);
  return `/faturas?${q}`;
}

// ── Formulário ──
export type LineForm = {
  key: string; description: string; quantity: string; unit: string; net: string; vatRate: string;
  /** "" sem artigo · "new" artigo novo · id de um artigo existente. */
  item: string; newName: string; baseUnit: Unit; factor: string;
  /** Conteúdo da embalagem lido no documento: só sugere a conversão. */
  packaging?: Packaging | null;
};
export type Packaging = { factor: number; baseUnit: Unit };
export type InvoiceForm = {
  supplierId: string; supplierName: string; supplierNif: string; docType: DocType; number: string; issueDate: string; dueDate: string;
  categoryId: string; locationId: string; creditedInvoiceId: string; net: string; vat: string; total: string; notes: string; lines: LineForm[];
};
/** `renamable`: ainda sem faturas confirmadas, por isso o nome pode corrigir-se na revisão. */
export type SupplierOption = { id: string; name: string; nif: string | null; renamable?: boolean };
export type ItemOption = { id: string; name: string; baseUnit: Unit };
export type KnownItem = { supplierId: string; descriptionKey: string; unitKey: string; itemId: string; factor: number };
export type PastPrice = { supplierId: string; itemId: string; date: string; price: number };

export const emptyLine = (key: string): LineForm => ({ key, description: "", quantity: "1", unit: "un", net: "", vatRate: "", item: "", newName: "", baseUnit: "kg", factor: "" });
export const emptyForm = (issueDate: string): InvoiceForm => ({
  supplierId: "", supplierName: "", supplierNif: "", docType: "FT", number: "", issueDate, dueDate: "", categoryId: "", locationId: "",
  creditedInvoiceId: "", net: "", vat: "", total: "", notes: "", lines: [],
});

/** Conversão óbvia quando a unidade faturada já é a unidade base; senão pede-se. */
export const defaultFactor = (unit: string, base: Unit) => (normalizeKey(unit) === base ? "1" : "");

export function applyKnown(line: LineForm, supplierId: string, known: KnownItem[]): LineForm {
  if (line.item || !line.description.trim()) return line;
  const k = known.find((x) => x.supplierId === supplierId && x.descriptionKey === normalizeKey(line.description) && x.unitKey === normalizeKey(line.unit));
  return k ? { ...line, item: k.itemId, factor: numberText(k.factor) } : line;
}

/** Escolher o artigo de uma linha: a conversão vem da embalagem lida, se a houver e a medida bater certo. */
export function linkItem(line: LineForm, item: string, items: ItemOption[]): LineForm {
  const known = items.find((i) => i.id === item);
  const pack = item ? line.packaging : null;
  const baseUnit = known?.baseUnit ?? pack?.baseUnit ?? line.baseUnit;
  return {
    ...line, item, baseUnit,
    newName: item === "new" ? line.newName || line.description : line.newName,
    factor: pack?.baseUnit === baseUnit ? numberText(pack.factor) : defaultFactor(line.unit, baseUnit),
  };
}

/** Preço por unidade base (euros, sem IVA), ou null se ainda não dá para calcular. */
export function basePrice(line: Pick<LineForm, "quantity" | "factor" | "net">): number | null {
  const q = parseDecimal(line.quantity), f = parseDecimal(line.factor), n = parseEuroToCents(line.net);
  return q && f && n && q > 0 && f > 0 && n > 0 ? n / 100 / (q * f) : null;
}

/** Última compra do artigo a este fornecedor até à data da fatura. `history` vem por ordem de data. */
export function lastPrice(history: PastPrice[], supplierId: string, itemId: string, issueDate: string) {
  return history.findLast((p) => p.supplierId === supplierId && p.itemId === itemId && (!issueDate || p.date <= issueDate)) ?? null;
}

const cents = (s: string) => (s.trim() ? parseEuroToCents(s) : 0);

/** Contas ao vivo. `null` = não há o que comparar. Diferenças em cêntimos. */
export function checkSums(f: Pick<InvoiceForm, "net" | "vat" | "total" | "lines">) {
  const net = cents(f.net), vat = cents(f.vat), total = cents(f.total);
  const lines = f.lines.map((l) => cents(l.net));
  const linesSum = lines.some((l) => l === null) ? null : (lines as number[]).reduce((a, b) => a + b, 0);
  const totalDiff = net === null || vat === null || total === null || !f.total.trim() ? null : total - net - vat;
  const linesDiff = !f.lines.length || linesSum === null || net === null ? null : linesSum - net;
  return {
    totalDiff, linesDiff, linesSum,
    totalOk: totalDiff !== null && Math.abs(totalDiff) <= 1,
    // Cada linha pode ter um arredondamento de meio cêntimo.
    linesOk: linesDiff !== null && Math.abs(linesDiff) <= Math.max(2, Math.ceil(f.lines.length / 2)),
  };
}

export type FormErrors = Record<string, string>;
/**
 * Converte o que está escrito no formulário. As chaves dos erros são os ids dos campos.
 * `confirming` exige também o que a confirmação exige.
 */
export function toInput(
  f: InvoiceForm, opts: { suppliers: SupplierOption[]; items: ItemOption[]; confirming: boolean },
): { ok: true; input: InvoiceInput } | { ok: false; errors: FormErrors } {
  const errors: FormErrors = {};
  const money = (id: string, s: string) => {
    const c = cents(s);
    if (c === null || c < 0 || c > 100_000_000) { errors[id] = "Escreve um valor, por exemplo 12,50."; return 0; }
    return c;
  };

  let supplier: InvoiceInput["supplier"] = { kind: "none" };
  if (f.supplierId === "new") {
    const name = f.supplierName.trim(), nif = f.supplierNif.replace(/\s/g, "") || null;
    if (nif && !isValidNif(nif)) errors.supplierNif = "Este NIF não é válido.";
    const same = opts.suppliers.find((s) => (nif ? s.nif === nif : normalizeKey(s.name) === normalizeKey(name)));
    if (same) supplier = { kind: "existing", supplierId: same.id };
    else if (name) supplier = { kind: "new", name, nif };
    else errors.supplierName = "Escreve o nome do fornecedor.";
  } else if (f.supplierId) supplier = { kind: "existing", supplierId: f.supplierId };

  const lines: LineInput[] = [];
  for (const [i, l] of f.lines.entries()) {
    if (!l.description.trim() && !l.net.trim() && !l.item) continue;
    const id = `line-${i}`;
    if (!l.description.trim()) errors[`${id}-description`] = "Falta a descrição.";
    const quantity = parseDecimal(l.quantity);
    if (quantity === null || quantity < 0 || quantity > 1_000_000) errors[`${id}-quantity`] = "Escreve a quantidade.";
    const netCents = money(`${id}-net`, l.net);
    const vatRate = l.vatRate.trim() ? parseDecimal(l.vatRate) : null;
    if (l.vatRate.trim() && (vatRate === null || vatRate < 0 || vatRate > 100)) errors[`${id}-vatRate`] = "IVA entre 0 e 100.";

    let item: LineInput["item"] = { kind: "none" };
    if (l.item) {
      const factor = parseDecimal(l.factor);
      if (factor === null || factor <= 0 || factor > 100_000) errors[`${id}-factor`] = "Diz quanto é 1 unidade faturada.";
      else if (l.item !== "new") item = { kind: "existing", itemId: l.item, factor };
      else {
        const name = l.newName.trim();
        const same = opts.items.find((x) => normalizeKey(x.name) === normalizeKey(name));
        if (!name) errors[`${id}-newName`] = "Dá um nome ao artigo.";
        else if (same && same.baseUnit !== l.baseUnit) errors[`${id}-newName`] = `Já existe e mede-se em ${same.baseUnit}.`;
        else item = same ? { kind: "existing", itemId: same.id, factor } : { kind: "new", name, baseUnit: l.baseUnit, factor };
      }
    }
    lines.push({ description: l.description.trim(), quantity: quantity ?? 0, unit: l.unit.trim() || "un", netCents, vatRate, item });
  }

  const input: InvoiceInput = {
    supplier, docType: f.docType, number: f.number.trim() || null, issueDate: f.issueDate || null, dueDate: f.dueDate || null,
    categoryId: f.categoryId || null, locationId: f.locationId || null,
    creditedInvoiceId: f.docType === "NC" ? f.creditedInvoiceId || null : null,
    netCents: money("net", f.net), vatCents: money("vat", f.vat), totalCents: money("total", f.total),
    notes: f.notes.trim() || null, lines,
  };
  if (opts.confirming) {
    if (supplier.kind === "none" && !errors.supplierName) errors.supplier = "Escolhe o fornecedor.";
    if (!input.issueDate) errors.issueDate = "Falta a data.";
    if (!input.number && f.docType !== "DR") errors.number = "Falta o número.";
    if (!errors.total && input.totalCents <= 0) errors.total = "Falta o total.";
    else if (!errors.total && Math.abs(input.netCents + input.vatCents - input.totalCents) > 1) errors.total = "Sem IVA mais IVA não dá o total.";
    if (input.issueDate && input.dueDate && input.dueDate < input.issueDate) errors.dueDate = "Não pode ser antes da data.";
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, input };
}

// ── Documento ──
export const DOCUMENT_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
/** `inline` com o nome em ASCII e em UTF-8 (RFC 6266), sem aspas nem quebras de linha injetáveis. */
export function contentDisposition(filename: string): string {
  const clean = filename.toWellFormed().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 150) || "documento";
  const ascii = clean.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const utf8 = encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `inline; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

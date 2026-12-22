import { addDays, formatDate } from "./dates";
import { formatEuro, formatPct, formatUnitPrice } from "./money";

/*
 * Preços e argumentos de negociação, sem base de dados e sem IA.
 * Cada frase sai de números do histórico; sem dados suficientes não há frase.
 */

export type PricePoint = {
  item_id: string; item: string; base_unit: string; supplier_id: string; supplier: string;
  invoice_id: string; date: string; base_qty: number; net_cents: number; unit_price: number;
};

/** Junta as linhas do mesmo artigo na mesma fatura num só preço (média ponderada). Mantém a ordem. */
export function perDelivery<T extends PricePoint>(lines: T[]): T[] {
  const map = new Map<string, T>();
  for (const l of lines) {
    const key = `${l.invoice_id}:${l.item_id}`;
    const prev = map.get(key);
    if (!prev) { map.set(key, { ...l }); continue; }
    prev.base_qty += l.base_qty;
    prev.net_cents += l.net_cents;
    prev.unit_price = prev.net_cents / 100 / prev.base_qty;
  }
  return [...map.values()];
}

const groupBy = <T>(list: T[], key: (x: T) => string) => {
  const m = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    const g = m.get(k);
    if (g) g.push(x); else m.set(k, [x]);
  }
  return [...m.values()];
};
const reaches = (now: number, before: number, minPct: number) => Math.round((now / before - 1) * 10_000) / 100 >= Math.max(minPct, 0.01);

/** Cêntimos a mais por mês, ao ritmo de compra dos últimos 90 dias. */
const extraPerMonth = (history: PricePoint[], before: number, now: number, today: string) => {
  const qty = history.filter((p) => p.date > addDays(today, -90)).reduce((s, p) => s + p.base_qty, 0);
  return { qty90: qty, cents: Math.round(((now - before) * qty * 100) / 3) };
};

export type Rise = {
  itemId: string; item: string; unit: string; supplierId: string; supplier: string; invoiceId: string;
  date: string; before: number; now: number; pct: number; extraMonthCents: number;
};
/**
 * Subidas com pelo menos uma compra mais cara nos últimos `days` dias, por artigo e fornecedor:
 * do preço antes da primeira subida ao preço atual. Se entretanto voltou a descer, não aparece.
 * `purchases` vem ordenado por data.
 */
export function recentRises(purchases: PricePoint[], o: { today: string; minPct: number; days?: number }): Rise[] {
  const from = addDays(o.today, -(o.days ?? 14));
  return groupBy(perDelivery(purchases), (p) => `${p.item_id}:${p.supplier_id}`).flatMap((h) => {
    const first = h.findIndex((p, i) => i > 0 && p.date >= from && p.unit_price > h[i - 1].unit_price);
    if (first < 0) return [];
    const before = h[first - 1].unit_price;
    const last = h[h.length - 1];
    if (!reaches(last.unit_price, before, o.minPct)) return [];
    return [{
      itemId: last.item_id, item: last.item, unit: last.base_unit, supplierId: last.supplier_id, supplier: last.supplier,
      invoiceId: last.invoice_id, date: last.date, before, now: last.unit_price, pct: (last.unit_price / before - 1) * 100,
      extraMonthCents: extraPerMonth(h, before, last.unit_price, o.today).cents,
    }];
  }).sort((a, b) => b.extraMonthCents - a.extraMonthCents || b.pct - a.pct);
}

export type PaidInvoice = { dueDate: string; outstandingCents: number; lastPaidOn: string | null };
export type NegotiationInput = {
  supplierId: string; supplierName: string; restaurant: string; today: string; minPct: number;
  /** Compras dos últimos 12 meses dos artigos deste fornecedor, a todos os fornecedores, por ordem de data. */
  purchases: PricePoint[];
  /** Faturas deste fornecedor nos últimos 12 meses, sem notas de crédito. Total líquido já com as NC descontadas. */
  invoiceCount: number; totalCents: number; firstDate: string | null;
  /** Só faturas a prazo (FT/ND) deste fornecedor. */
  terms: PaidInvoice[];
};
export type Argument = { kind: "volume" | "rise" | "cheaper" | "punctual"; text: string; message: string };
export type Negotiation = { arguments: Argument[]; message: string | null };

const MIN_INVOICES = 3;
const MIN_DUE = 5;

export function negotiate(i: NegotiationInput): Negotiation {
  const args: Argument[] = [];
  const deliveries = perDelivery(i.purchases);
  const mine = groupBy(deliveries.filter((p) => p.supplier_id === i.supplierId), (p) => p.item_id);

  if (i.invoiceCount >= MIN_INVOICES && i.totalCents > 0 && i.firstDate) {
    const facts = `desde ${formatDate(i.firstDate)}: ${i.invoiceCount} faturas, ${formatEuro(i.totalCents)} com IVA`;
    args.push({ kind: "volume", text: `Volume ${facts}.`, message: `Temos sido clientes regulares ${facts}.` });
  }

  const rises = mine.flatMap((h) => {
    const first = h[0], last = h[h.length - 1];
    if (h.length < 2 || !reaches(last.unit_price, first.unit_price, i.minPct)) return [];
    return [{ first, last, ...extraPerMonth(h, first.unit_price, last.unit_price, i.today) }];
  }).sort((a, b) => b.cents - a.cents).slice(0, 5);
  for (const r of rises) {
    const change = `${r.last.item}: passou de ${formatUnitPrice(r.first.unit_price)} (${formatDate(r.first.date)}) para ${formatUnitPrice(r.last.unit_price)} por ${r.last.base_unit} (${formatPct((r.last.unit_price / r.first.unit_price - 1) * 100)})`;
    const cost = r.cents > 0 ? ` Ao ritmo dos últimos 90 dias, são mais ${formatEuro(r.cents)} por mês.` : "";
    args.push({ kind: "rise", text: `${change}.${cost}`, message: `${change}.${cost}` });
  }

  const recent = addDays(i.today, -180);
  const cheaper = mine.flatMap((h) => {
    const last = h[h.length - 1];
    if (last.date < recent) return [];
    // O último preço de cada outro fornecedor: um preço antigo já não serve de argumento.
    const others = groupBy(deliveries.filter((p) => p.item_id === last.item_id && p.supplier_id !== i.supplierId), (p) => p.supplier_id)
      .map((g) => g[g.length - 1]).filter((p) => p.date >= recent && reaches(last.unit_price, p.unit_price, i.minPct))
      .sort((a, b) => a.unit_price - b.unit_price);
    return others.length ? [{ last, other: others[0], cents: extraPerMonth(h, others[0].unit_price, last.unit_price, i.today).cents }] : [];
  }).sort((a, b) => b.cents - a.cents).slice(0, 5);
  for (const c of cheaper) {
    const price = `${formatUnitPrice(c.other.unit_price)} por ${c.last.base_unit} em ${formatDate(c.other.date)}`;
    const yours = `${formatUnitPrice(c.last.unit_price)} em ${formatDate(c.last.date)}`;
    const diff = c.cents > 0 ? ` A diferença são cerca de ${formatEuro(c.cents)} por mês.` : "";
    args.push({
      kind: "cheaper",
      text: `${c.last.item}: comprámos a ${c.other.supplier} a ${price}. Aqui pagámos ${yours}.${diff}`,
      message: `${c.last.item}: comprámos noutro fornecedor a ${price}. O vosso último preço foi ${yours}.`,
    });
  }

  const due = i.terms.filter((t) => t.dueDate < i.today);
  const onTime = due.filter((t) => t.outstandingCents === 0 && t.lastPaidOn !== null && t.lastPaidOn <= t.dueDate).length;
  const late = due.some((t) => t.outstandingCents > 0);
  if (!late && due.length >= MIN_DUE && onTime / due.length >= 0.9) {
    const facts = `${onTime} das ${due.length} faturas já vencidas foram pagas dentro do prazo`;
    args.push({ kind: "punctual", text: `Pagamentos em dia: ${facts}.`, message: `Pagamos a horas: ${facts}.` });
  }

  if (!args.length) return { arguments: [], message: null };
  const ask = rises.length || cheaper.length
    ? "Conseguem rever estes preços?"
    : "Podemos falar sobre melhores condições de preço ou de pagamento?";
  return {
    arguments: args,
    message: [`Olá, ${i.supplierName}.`, "", `Estive a rever as nossas compras:`, ...args.map((a) => `- ${a.message}`), "", ask, "", "Obrigado,", i.restaurant].join("\n"),
  };
}

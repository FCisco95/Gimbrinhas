import { sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import type { BASE_UNITS, DOC_TYPES } from "@/db/schema";

/*
 * Leituras. Só as faturas confirmadas contam. Notas de crédito subtraem.
 * A RLS já limita tudo à organização; nenhuma consulta precisa de filtrar org_id.
 */
const rows = async <T>(tx: Tx, q: SQL): Promise<T[]> => {
  const r = (await tx.execute(q)) as unknown as { rows?: T[] } | T[];
  return Array.isArray(r) ? r : (r.rows ?? []);
};

export type InvoiceRow = {
  id: string; supplier_id: string | null; supplier: string | null; category_id: string | null; category: string | null;
  doc_type: (typeof DOC_TYPES)[number]; number: string | null; issue_date: string | null; due_date: string | null;
  total_cents: number; outstanding_cents: number; status: "review" | "confirmed" | "void"; source: string; document_id: string | null; created_at: string;
};
const invoiceBase = sql`
  select i.id, i.supplier_id, s.name as supplier, i.category_id, c.name as category, i.doc_type, i.number,
         i.issue_date::text as issue_date, i.due_date::text as due_date, i.total_cents, i.status, i.source, i.document_id, i.created_at::text as created_at,
         case when i.status <> 'confirmed' or i.doc_type = 'NC' then 0 else greatest(0, i.total_cents - z.settled) end::int as outstanding_cents,
         case when i.status <> 'confirmed' or i.doc_type = 'NC' then 0 else greatest(0, z.settled - i.total_cents) end::int as excess_cents
  from invoices i cross join lateral (select
           coalesce((select sum(p.amount_cents) from payments p where p.invoice_id = i.id), 0)
           + coalesce((select sum(n.total_cents) from invoices n where n.credited_invoice_id = i.id and n.status = 'confirmed'), 0) as settled) z
  left join suppliers s on s.id = i.supplier_id left join categories c on c.id = i.category_id`;

export type InvoiceFilter = {
  state?: "review" | "unpaid" | "overdue" | "paid" | "void"; supplierId?: string; categoryId?: string;
  from?: string; to?: string; search?: string; today: string; limit?: number;
};
export function listInvoices(tx: Tx, f: InvoiceFilter) {
  const w: SQL[] = [sql`true`];
  if (f.state === "review" || f.state === "void") w.push(sql`x.status = ${f.state}`);
  else if (f.state) {
    w.push(sql`x.status = 'confirmed'`);
    w.push(f.state === "paid" ? sql`x.outstanding_cents = 0` : sql`x.outstanding_cents > 0`);
    if (f.state === "overdue") w.push(sql`x.due_date < ${f.today}`);
  } else w.push(sql`x.status <> 'void'`);
  if (f.supplierId) w.push(sql`x.supplier_id = ${f.supplierId}::uuid`);
  if (f.categoryId) w.push(sql`x.category_id = ${f.categoryId}::uuid`);
  if (f.from) w.push(sql`x.issue_date >= ${f.from}`);
  if (f.to) w.push(sql`x.issue_date <= ${f.to}`);
  if (f.search) {
    const like = `%${f.search.replace(/[\\%_]/g, "\\$&")}%`;
    w.push(sql`(x.supplier ilike ${like} or x.number ilike ${like})`);
  }
  const order = f.state === "unpaid" || f.state === "overdue" ? sql`x.due_date asc nulls last` : sql`x.issue_date desc nulls first, x.created_at desc`;
  return rows<InvoiceRow>(tx, sql`select * from (${invoiceBase}) x where ${sql.join(w, sql` and `)} order by ${order} limit ${f.limit ?? 200}`);
}

export type Totals = { spent_cents: number; previous_cents: number; owed_cents: number; overdue_cents: number; review_count: number; loose_credit_cents: number };
/** `from`..`to` é o período atual; `prevFrom`..`prevTo` o período com que se compara. Valores com IVA. */
// loose_credit_cents: notas de crédito soltas mais o que as associadas passam do valor em dívida.
export async function totals(tx: Tx, p: { from: string; to: string; prevFrom: string; prevTo: string; today: string }): Promise<Totals> {
  const spent = (a: string, b: string) => sql`coalesce(sum(case when x.doc_type = 'NC' then -x.total_cents else x.total_cents end) filter (where x.status = 'confirmed' and x.issue_date between ${a} and ${b}), 0)::int`;
  const [r] = await rows<Totals>(tx, sql`select ${spent(p.from, p.to)} as spent_cents, ${spent(p.prevFrom, p.prevTo)} as previous_cents,
      coalesce(sum(x.outstanding_cents), 0)::int as owed_cents,
      coalesce(sum(x.outstanding_cents) filter (where x.due_date < ${p.today}), 0)::int as overdue_cents,
      count(*) filter (where x.status = 'review')::int as review_count,
      coalesce((select sum(n.total_cents) from invoices n where n.doc_type = 'NC' and n.status = 'confirmed' and n.credited_invoice_id is null), 0)::int + coalesce(sum(x.excess_cents), 0)::int as loose_credit_cents
    from (${invoiceBase}) x`);
  return r;
}

export type CategorySpend = { id: string; name: string; monthly_budget_cents: number | null; spent_cents: number };
export const spendByCategory = (tx: Tx, from: string, to: string) => rows<CategorySpend>(tx, sql`
  select c.id, c.name, c.monthly_budget_cents, coalesce(sum(case when i.doc_type = 'NC' then -i.total_cents else i.total_cents end), 0)::int as spent_cents
  from categories c left join invoices i on i.category_id = c.id and i.status = 'confirmed' and i.issue_date between ${from} and ${to}
  group by c.id order by spent_cents desc, c.name`);

export type SupplierRow = { id: string; name: string; nif: string | null; email: string | null; phone: string | null; payment_terms_days: number; category_id: string | null; spent_12m_cents: number; owed_cents: number; invoice_count: number; last_date: string | null };
/** `owed_cents` pode ser negativo: o fornecedor deve ao restaurante (nota de crédito por usar). */
export const listSuppliers = (tx: Tx, today: string) => rows<SupplierRow>(tx, sql`
  select s.id, s.name, s.nif, s.email, s.phone, s.payment_terms_days, s.category_id,
    coalesce(sum(case when i.doc_type = 'NC' then -i.total_cents else i.total_cents end) filter (where i.issue_date > (${today}::date - interval '12 months')), 0)::int as spent_12m_cents,
    (coalesce(sum(case when i.doc_type = 'NC' then -i.total_cents else i.total_cents end), 0)
      - coalesce((select sum(p.amount_cents) from payments p join invoices pi on pi.id = p.invoice_id where pi.supplier_id = s.id and pi.status = 'confirmed'), 0))::int as owed_cents,
    count(i.id)::int as invoice_count, max(i.issue_date)::text as last_date
  from suppliers s left join invoices i on i.supplier_id = s.id and i.status = 'confirmed'
  group by s.id order by spent_12m_cents desc, s.name`);

/** Uma compra de um artigo. `unit_price` em euros por unidade base, sem IVA e já com desconto. */
export type Purchase = { item_id: string; item: string; base_unit: (typeof BASE_UNITS)[number]; supplier_id: string; supplier: string; invoice_id: string; date: string; base_qty: number; net_cents: number; unit_price: number };
// Ofertas (valor zero) e notas de crédito não são preços: ficam de fora.
const purchases = sql`
  select l.item_id, it.name as item, it.base_unit, i.supplier_id, s.name as supplier, i.id as invoice_id, i.issue_date::text as date, i.confirmed_at,
         (l.quantity * l.factor)::float8 as base_qty, l.net_cents, (l.net_cents / 100.0 / (l.quantity * l.factor))::float8 as unit_price, l.position
  from invoice_lines l join invoices i on i.id = l.invoice_id join items it on it.id = l.item_id join suppliers s on s.id = i.supplier_id
  where i.status = 'confirmed' and i.doc_type <> 'NC' and l.quantity > 0 and l.net_cents > 0`;
export const purchaseHistory = (tx: Tx, f: { itemIds?: string[]; supplierId?: string; from?: string }) => {
  if (f.itemIds && !f.itemIds.length) return Promise.resolve([]);
  return rows<Purchase>(tx, sql`select * from (${purchases}) p where true
    ${f.itemIds ? sql`and p.item_id in (${sql.join(f.itemIds.map((i) => sql`${i}::uuid`), sql`, `)})` : sql``}
    ${f.supplierId ? sql`and p.supplier_id = ${f.supplierId}::uuid` : sql``}
    ${f.from ? sql`and p.date >= ${f.from}` : sql``}
    order by p.date, p.confirmed_at, p.position`);
};

// O mesmo artigo em duas linhas da mesma fatura é uma só compra, ao preço médio.
const deliveries = sql`
  select q.item_id, q.item, q.base_unit, q.supplier_id, q.supplier, q.invoice_id, q.date, q.confirmed_at,
         sum(q.base_qty) as base_qty, sum(q.net_cents)::int as net_cents, (sum(q.net_cents) / 100.0 / sum(q.base_qty))::float8 as unit_price
  from (${purchases}) q group by q.item_id, q.item, q.base_unit, q.supplier_id, q.supplier, q.invoice_id, q.date, q.confirmed_at`;

export type PriceChange = Purchase & { previous_price: number; previous_date: string; change_pct: number };
/** Cada compra comparada com a anterior do mesmo artigo ao mesmo fornecedor. Só subidas ≥ `minPct`. */
export const priceRises = (tx: Tx, f: { from: string; minPct: number; invoiceId?: string }) => rows<PriceChange>(tx, sql`
  select * from (
    select w.*, ((w.unit_price / w.previous_price - 1) * 100)::float8 as change_pct from (
      select p.*, lag(p.unit_price) over prev as previous_price, lag(p.date) over prev as previous_date
      from (${deliveries}) p window prev as (partition by p.item_id, p.supplier_id order by p.date, p.confirmed_at)
    ) w where w.previous_price is not null
  ) z where z.date >= ${f.from} and round(z.change_pct::numeric, 2) >= ${f.minPct}::numeric ${f.invoiceId ? sql`and z.invoice_id = ${f.invoiceId}::uuid` : sql``}
  order by z.date desc, z.change_pct desc`);

export type ItemRow = { id: string; name: string; base_unit: (typeof BASE_UNITS)[number]; spent_cents: number; base_qty: number; avg_price: number | null; min_price: number | null; max_price: number | null; last_price: number | null; last_date: string | null; supplier_count: number; purchase_count: number };
/** Artigos por valor gasto desde `from` (sem IVA). `avg_price` é a média ponderada pela quantidade: o custo real. */
export const listItems = (tx: Tx, from: string) => rows<ItemRow>(tx, sql`
  select it.id, it.name, it.base_unit, coalesce(sum(p.net_cents), 0)::int as spent_cents, coalesce(sum(p.base_qty), 0)::float8 as base_qty,
    (sum(p.net_cents) / 100.0 / nullif(sum(p.base_qty), 0))::float8 as avg_price, min(p.unit_price) as min_price, max(p.unit_price) as max_price,
    (array_agg(p.unit_price order by p.date desc, p.confirmed_at desc) filter (where p.item_id is not null))[1] as last_price, max(p.date) as last_date,
    count(distinct p.supplier_id)::int as supplier_count, count(p.item_id)::int as purchase_count
  from items it left join (${purchases}) p on p.item_id = it.id and p.date >= ${from}
  group by it.id order by spent_cents desc, it.name`);

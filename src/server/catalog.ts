import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/db/client";
import { categories, invoices, items, locations, organizations, recurringExpenses, suppliers } from "@/db/schema";
import { addDays, addMonths, isIsoDate, monthStart } from "@/domain/dates";
import { nifSchema } from "@/domain/invoice-input";
import { parseDecimal, parseEuroToCents } from "@/domain/money";
import type { PaidInvoice } from "@/domain/negotiation";
import { UserError } from "./errors";
import { generateRecurring } from "./recurring";

/* Fornecedores, artigos, categorias, restaurante e despesas recorrentes: leituras e escritas. */

const name = z.string("Falta o nome.").trim().min(1, "Falta o nome.").max(120, "O nome é demasiado longo.");
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === undefined || (typeof v === "string" && !v.trim()) ? null : typeof v === "string" ? v.trim() : v), schema.nullable());
const euros = (label: string) => z.string().transform((v, ctx) => {
  const cents = parseEuroToCents(v);
  if (cents === null || cents < 0 || cents > 100_000_000) { ctx.addIssue({ code: "custom", message: `${label}: escreve um valor como 950,00.` }); return z.NEVER; }
  return cents;
});

// ── Restaurante ──
export const getOrg = async (tx: Tx) => (await tx.select().from(organizations))[0];
export const orgInput = z.object({
  name,
  nif: optional(nifSchema),
  priceAlertPct: z.string().transform((v, ctx) => {
    const n = parseDecimal(v.replace("%", ""));
    if (n === null || n < 0 || n > 100) { ctx.addIssue({ code: "custom", message: "O alerta de preço é uma percentagem entre 0 e 100." }); return z.NEVER; }
    return n;
  }),
});
export async function saveOrg(tx: Tx, orgId: string, input: z.infer<typeof orgInput>) {
  await tx.update(organizations).set(input).where(eq(organizations.id, orgId));
}

// ── Categorias ──
export const listCategories = (tx: Tx) => tx.select().from(categories).orderBy(asc(categories.name));
export const categoryInput = z.object({ name, monthlyBudgetCents: optional(euros("Orçamento").refine((c) => c <= 2_000_000_000)) });
export async function saveCategory(tx: Tx, orgId: string, id: string | null, input: z.infer<typeof categoryInput>) {
  const same = await tx.select({ id: categories.id }).from(categories)
    .where(and(sql`lower(${categories.name}) = lower(${input.name})`, id ? ne(categories.id, id) : undefined)).limit(1);
  if (same.length) throw new UserError("Já tens uma categoria com esse nome.");
  if (id) await tx.update(categories).set(input).where(eq(categories.id, id));
  else await tx.insert(categories).values({ orgId, ...input });
}

// ── Artigos ──
export const listArticles = (tx: Tx) => tx.select().from(items).orderBy(asc(items.name));
export const getArticle = async (tx: Tx, id: string) => (await tx.select().from(items).where(eq(items.id, id)))[0];
export const articleName = name;
export async function renameArticle(tx: Tx, id: string, newName: string) {
  const same = await tx.select({ id: items.id }).from(items).where(and(sql`lower(${items.name}) = lower(${newName})`, ne(items.id, id))).limit(1);
  if (same.length) throw new UserError("Já tens um artigo com esse nome.");
  await tx.update(items).set({ name: newName }).where(eq(items.id, id));
}

// ── Fornecedores ──
export const getSupplier = async (tx: Tx, id: string) => (await tx.select().from(suppliers).where(eq(suppliers.id, id)))[0];
export const listSupplierNames = (tx: Tx) => tx.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).orderBy(asc(suppliers.name));
export const supplierInput = z.object({
  name,
  nif: optional(nifSchema),
  email: optional(z.email("Email inválido.").max(200)),
  phone: optional(z.string().max(30, "Telefone demasiado longo.")),
  paymentTermsDays: z.coerce.number("Prazo inválido.").int("O prazo é um número de dias.").min(0, "O prazo não pode ser negativo.").max(365, "Prazo máximo: 365 dias."),
  categoryId: optional(z.uuid()),
});
export async function saveSupplier(tx: Tx, id: string, input: z.infer<typeof supplierInput>) {
  if (input.nif) {
    const same = await tx.select({ name: suppliers.name }).from(suppliers).where(and(eq(suppliers.nif, input.nif), ne(suppliers.id, id))).limit(1);
    if (same.length) throw new UserError(`Esse NIF já é do fornecedor ${same[0].name}.`);
  }
  await tx.update(suppliers).set(input).where(eq(suppliers.id, id));
}

/** Números deste fornecedor nos últimos 12 meses, para a negociação. */
export async function supplierYear(tx: Tx, supplierId: string, today: string) {
  const r = (await tx.execute(sql`
    select i.doc_type, i.issue_date::text as date, i.due_date::text as due, i.total_cents,
      coalesce((select sum(p.amount_cents) from payments p where p.invoice_id = i.id), 0)::int as paid,
      (select max(p.paid_on)::text from payments p where p.invoice_id = i.id) as last_paid,
      coalesce((select sum(n.total_cents) from invoices n where n.credited_invoice_id = i.id and n.status = 'confirmed'), 0)::int as credited
    from invoices i where i.supplier_id = ${supplierId}::uuid and i.status = 'confirmed' and i.issue_date > ${addDays(today, -365)}
    order by i.issue_date`)) as unknown as { rows?: YearRow[] } | YearRow[];
  const list = Array.isArray(r) ? r : (r.rows ?? []);
  const bills = list.filter((x) => x.doc_type !== "NC");
  return {
    invoiceCount: bills.length,
    totalCents: list.reduce((s, x) => s + (x.doc_type === "NC" ? -x.total_cents : x.total_cents), 0),
    firstDate: bills[0]?.date ?? null,
    terms: bills.filter((x) => (x.doc_type === "FT" || x.doc_type === "ND") && x.due).map((x): PaidInvoice => ({
      dueDate: x.due!, lastPaidOn: x.last_paid, outstandingCents: Math.max(0, x.total_cents - x.paid - x.credited),
    })),
  };
}
type YearRow = { doc_type: string; date: string; due: string | null; total_cents: number; paid: number; last_paid: string | null; credited: number };

// ── Despesas recorrentes ──
const MONTHS = { monthly: 1, quarterly: 3, yearly: 12 } as const;
export const recurringInput = z.object({
  supplierId: z.union([z.uuid(), z.literal("new")], "Escolhe o fornecedor."),
  supplierName: optional(name),
  categoryId: optional(z.uuid()),
  description: z.string().trim().min(1, "Falta a descrição.").max(120, "A descrição é demasiado longa."),
  netCents: euros("Valor sem IVA"),
  vatCents: z.preprocess((v) => (typeof v === "string" && !v.trim() ? "0" : v), euros("IVA")),
  frequency: z.enum(["monthly", "quarterly", "yearly"]),
  nextDate: z.string().refine(isIsoDate, "Escolhe a data."),
  autoPaid: z.literal("on").optional().transform((v) => v === "on"),
}).refine((r) => r.netCents + r.vatCents > 0, "O valor tem de ser maior do que zero.");

export const listRecurring = (tx: Tx) => tx.select({ r: recurringExpenses, supplier: suppliers.name, category: categories.name })
  .from(recurringExpenses)
  .innerJoin(suppliers, eq(suppliers.id, recurringExpenses.supplierId))
  .leftJoin(categories, eq(categories.id, recurringExpenses.categoryId))
  .orderBy(sql`${recurringExpenses.active} desc`, asc(recurringExpenses.nextDate), asc(recurringExpenses.description));

async function launchedInMonth(tx: Tx, recurringId: string, date: string) {
  const rows = await tx.select({ id: invoices.id }).from(invoices).where(and(
    eq(invoices.recurringId, recurringId), ne(invoices.status, "void"),
    sql`to_char(${invoices.issueDate}, 'YYYY-MM') = ${date.slice(0, 7)}`,
  )).limit(1);
  return rows.length > 0;
}

export async function saveRecurring(tx: Tx, orgId: string, id: string | null, input: z.infer<typeof recurringInput>, today: string) {
  const [current] = id ? await tx.select().from(recurringExpenses).where(eq(recurringExpenses.id, id)).for("update") : [];
  if (id && !current) throw new UserError("Esta despesa já não existe.");
  const { supplierName, supplierId: chosen, ...values } = input;
  const moved = !current || current.nextDate !== values.nextDate;
  if (moved) {
    // Nunca se criam meses para trás sem a pessoa dar por isso.
    if (values.nextDate < monthStart(today)) throw new UserError("A data tem de ser deste mês ou mais à frente.");
    if (values.nextDate > addMonths(today, 24)) throw new UserError("A data está demasiado longe.");
    if (current && await launchedInMonth(tx, current.id, values.nextDate)) throw new UserError("Esse mês já foi lançado. Escolhe o mês seguinte.");
  }
  let supplierId = chosen;
  if (chosen === "new") {
    if (!supplierName) throw new UserError("Escreve o nome do fornecedor.");
    const [found] = await tx.select().from(suppliers).where(sql`lower(${suppliers.name}) = lower(${supplierName})`).limit(1);
    supplierId = found?.id ?? (await tx.insert(suppliers).values({ orgId, name: supplierName, categoryId: values.categoryId }).returning())[0].id;
  }
  // Sem mudar a data, mantém-se o dia pedido (31 continua 31 depois de fevereiro).
  const data = { ...values, supplierId, dayOfMonth: moved ? Number(values.nextDate.slice(8)) : current!.dayOfMonth };
  if (current) await tx.update(recurringExpenses).set(data).where(eq(recurringExpenses.id, current.id));
  else {
    const [loc] = await tx.select({ id: locations.id }).from(locations).limit(1);
    await tx.insert(recurringExpenses).values({ orgId, locationId: loc?.id ?? null, ...data });
  }
  await generateRecurring(tx, orgId, today);
}

/** Ao retomar, o tempo em pausa não se cobra: a próxima data passa para hoje ou depois. */
export async function setRecurringActive(tx: Tx, orgId: string, id: string, active: boolean, today: string) {
  const [r] = await tx.select().from(recurringExpenses).where(eq(recurringExpenses.id, id)).for("update");
  if (!r) throw new UserError("Esta despesa já não existe.");
  let next = r.nextDate;
  if (active && !r.active) while (next < today || await launchedInMonth(tx, id, next)) next = addMonths(next, MONTHS[r.frequency], r.dayOfMonth);
  await tx.update(recurringExpenses).set({ active, nextDate: next }).where(eq(recurringExpenses.id, id));
  if (active) await generateRecurring(tx, orgId, today);
}

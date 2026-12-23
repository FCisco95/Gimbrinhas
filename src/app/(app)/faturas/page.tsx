import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { DOC_LABELS, dueLabel, filterHref, listTotals, parseFilters, PERIODS, TABS } from "@/components/invoice/logic";
import { buttonClass, Empty, Field, Input, Notice, PageHeader, Select, Sheet, Tag } from "@/components/ui";
import { categories, suppliers } from "@/db/schema";
import { formatDate, todayInLisbon } from "@/domain/dates";
import { formatEuro } from "@/domain/money";
import { cn } from "@/lib/cn";
import { run } from "@/server/context";
import { listInvoices, type InvoiceRow } from "@/server/queries";

export const metadata: Metadata = { title: "Faturas" };
const LIMIT = 200;

export default async function InvoicesPage({ searchParams }: PageProps<"/faturas">) {
  const today = todayInLisbon();
  const f = parseFilters(await searchParams, today);
  const data = await run(async (tx) => ({
    rows: await listInvoices(tx, { state: f.tab.state, supplierId: f.supplierId || undefined, categoryId: f.categoryId || undefined, from: f.from, to: f.to, search: f.search || undefined, today, limit: LIMIT }),
    suppliers: await tx.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).orderBy(asc(suppliers.name)),
    categories: await tx.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.name)),
  }));
  const { rows } = data;
  const sums = listTotals(rows);

  return (
    <>
      <PageHeader title="Faturas" action={<div className="flex flex-wrap gap-2"><Link href="/exportar" className={buttonClass("secondary", "whitespace-nowrap px-3.5 text-[0.95rem]")}>Mandar ao contabilista</Link><Link href="/faturas/nova" className={buttonClass("secondary", "whitespace-nowrap px-3.5 text-[0.95rem]")}>Escrever à mão</Link></div>} />

      <nav aria-label="Estado" className="mb-3 flex flex-wrap gap-1">
        {TABS.filter((t) => t.key !== "anuladas" || f.tab.key === "anuladas" || f.tab.key === "todas").map((t) => (
          <Link key={t.key} href={filterHref(f, t.key)} aria-current={t.key === f.tab.key ? "page" : undefined}
            className={cn("flex min-h-11 items-center rounded-md px-3 font-semibold", t.key === f.tab.key ? "bg-brand text-brand-ink" : "text-ink-2 hover:bg-paper")}>{t.label}</Link>
        ))}
      </nav>

      <details className="mb-4" open={f.filtered}>
        <summary className="min-h-11 content-center font-semibold text-brand">Filtrar e procurar</summary>
        {/* A chave repõe os campos quando o URL muda. */}
        <form key={filterHref(f, f.tab.key)} action="/faturas" role="search" className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <input type="hidden" name="estado" value={f.tab.key} />
          <Field label="Procurar" className="col-span-2"><Input type="search" name="q" defaultValue={f.search} placeholder="Fornecedor ou número" maxLength={100} /></Field>
          <Field label="Fornecedor" className="col-span-2 sm:col-span-1">
            <Select name="fornecedor" defaultValue={f.supplierId}><option value="">Todos</option>{data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          </Field>
          <Field label="Categoria" className="col-span-2 sm:col-span-1">
            <Select name="categoria" defaultValue={f.categoryId}><option value="">Todas</option>{data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </Field>
          <Field label="Período" className="col-span-2 sm:col-span-1">
            <Select name="periodo" defaultValue={f.periodo}>{PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</Select>
          </Field>
          <Field label="De" hint="Só em “Entre datas”."><Input type="date" name="de" defaultValue={f.de} /></Field>
          <Field label="Até"><Input type="date" name="ate" defaultValue={f.ate} /></Field>
          <div className="col-span-2 flex items-end gap-2 lg:col-span-1">
            <button type="submit" className={buttonClass("primary", "flex-1")}>Filtrar</button>
            {f.filtered && <Link href={`/faturas?estado=${f.tab.key}`} className={buttonClass("quiet")}>Limpar</Link>}
          </div>
        </form>
      </details>

      {rows.length === LIMIT && <Notice className="mb-3">A lista está cortada nas primeiras {LIMIT}. O total é só destas. Filtra para veres as outras.</Notice>}

      {rows.length === 0 ? <Sheet><NoRows tab={f.tab.key} filtered={f.filtered} /></Sheet> : (
        <>
          <p className="mb-2" role="status">
            {rows.length} {rows.length === 1 ? "fatura" : "faturas"} · total <strong>{formatEuro(sums.total)}</strong>
            {(f.tab.key === "por-pagar" || f.tab.key === "vencidas") && <> · em dívida <strong>{formatEuro(sums.outstanding)}</strong></>}
            {sums.skippedReview > 0 && <span className="text-ink-2"> (sem {sums.skippedReview} por rever)</span>}
          </p>
          <Sheet>
            <ul className="divide-y divide-rule md:hidden">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/faturas/${r.id}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{r.supplier ?? "Sem fornecedor"}</span>
                      <span className="block truncate text-sm text-ink-2">{r.issue_date ? formatDate(r.issue_date) : "Sem data"} · {r.number ?? DOC_LABELS[r.doc_type]}</span>
                    </span>
                    <span className="shrink-0 text-right"><span className="block font-semibold">{amount(r)}</span><State row={r} today={today} /></span>
                  </Link>
                </li>
              ))}
            </ul>
            <table className="hidden w-full md:table">
              <thead className="text-left text-sm text-ink-2">
                <tr>{["Fornecedor", "Número", "Data", "Categoria", "Estado"].map((h) => <th key={h} scope="col" className="px-4 py-2 font-semibold">{h}</th>)}<th scope="col" className="px-4 py-2 text-right font-semibold">Total</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-rule hover:bg-sunk">
                    <td className="px-4"><Link href={`/faturas/${r.id}`} className="flex min-h-11 items-center font-semibold text-brand">{r.supplier ?? "Sem fornecedor"}</Link></td>
                    <td className="px-4">{r.number ?? <span className="text-ink-2">{DOC_LABELS[r.doc_type]}</span>}</td>
                    <td className="px-4 whitespace-nowrap">{r.issue_date ? formatDate(r.issue_date) : "Sem data"}</td>
                    <td className="px-4 text-ink-2">{r.category}</td>
                    <td className="px-4"><State row={r} today={today} /></td>
                    <td className="px-4 text-right font-semibold whitespace-nowrap">{amount(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Sheet>
        </>
      )}
    </>
  );
}

const amount = (r: InvoiceRow) => `${r.doc_type === "NC" ? "−" : ""}${formatEuro(r.total_cents)}`;

function State({ row: r, today }: { row: InvoiceRow; today: string }) {
  if (r.status === "review") return <Tag tone="wait">Por rever</Tag>;
  if (r.status === "void") return <Tag>Anulada</Tag>;
  if (r.doc_type === "NC") return <Tag tone="info">Crédito</Tag>;
  if (r.outstanding_cents === 0) return <Tag tone="ok">Paga</Tag>;
  if (!r.due_date) return <Tag>Por pagar</Tag>;
  return <Tag tone={r.due_date < today ? "alert" : "neutral"}>{dueLabel(r.due_date, today)}</Tag>;
}

function NoRows({ tab, filtered }: { tab: string; filtered: boolean }) {
  if (filtered) return <Empty title="Nada com estes filtros" action={<Link href={`/faturas?estado=${tab}`} className={buttonClass("secondary")}>Limpar filtros</Link>}>Experimenta outro período ou fornecedor.</Empty>;
  const add = <Link href="/capturar" className={buttonClass("primary")}>Juntar fatura</Link>;
  if (tab === "por-rever") return <Empty title="Está tudo revisto" action={add}>As faturas novas aparecem aqui antes de contarem.</Empty>;
  if (tab === "por-pagar") return <Empty title="Não deves nada">Quando confirmares uma fatura por pagar, aparece aqui.</Empty>;
  if (tab === "vencidas") return <Empty title="Nenhuma fatura em atraso">Bom sinal.</Empty>;
  if (tab === "pagas") return <Empty title="Ainda não há faturas pagas">Regista o pagamento dentro da fatura.</Empty>;
  if (tab === "anuladas") return <Empty title="Não há faturas anuladas" />;
  return <Empty title="Ainda não tens faturas" action={add}>Fotografa a primeira ou envia o PDF.</Empty>;
}

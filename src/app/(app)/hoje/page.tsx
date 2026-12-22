import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { buttonClass, Empty, PageHeader, Sheet } from "@/components/ui";
import { addDays, addMonths, daysBetween, formatDate, monthStart, todayInLisbon } from "@/domain/dates";
import { formatEuro, formatPct, formatUnitPrice } from "@/domain/money";
import { recentRises } from "@/domain/negotiation";
import { cn } from "@/lib/cn";
import { getOrg } from "@/server/catalog";
import { run } from "@/server/context";
import { listInvoices, purchaseHistory, spendByCategory, totals, type InvoiceRow } from "@/server/queries";

export const metadata: Metadata = { title: "Hoje" };

/** "Os mesmos dias" do mês passado; no último dia do mês, o mês passado inteiro. */
function previousPeriod(today: string) {
  const from = addMonths(monthStart(today), -1);
  const lastDay = addDays(today, 1).endsWith("-01");
  return { from, to: lastDay ? addDays(monthStart(today), -1) : addMonths(today, -1) };
}
const sum = (list: InvoiceRow[]) => list.reduce((s, i) => s + i.outstanding_cents, 0);

export default async function Page() {
  const today = todayInLisbon();
  const month = monthStart(today);
  const prev = previousPeriod(today);
  const d = await run(async (tx) => ({
    org: await getOrg(tx),
    review: await listInvoices(tx, { state: "review", today }),
    unpaid: await listInvoices(tx, { state: "unpaid", today, limit: 1000 }),
    totals: await totals(tx, { from: month, to: today, prevFrom: prev.from, prevTo: prev.to, today }),
    categories: await spendByCategory(tx, month, today),
    history: await purchaseHistory(tx, { from: addDays(today, -365) }),
  }));
  const rises = recentRises(d.history, { today, minPct: d.org.priceAlertPct });
  const overdue = d.unpaid.filter((i) => i.due_date && i.due_date < today);
  const soon = d.unpaid.filter((i) => !i.due_date || (i.due_date >= today && i.due_date <= addDays(today, 7)));
  const calm = !d.review.length && !rises.length && !overdue.length;
  const { spent_cents: spent, previous_cents: previous, loose_credit_cents: credit } = d.totals;
  const delta = previous > 0 ? (spent / previous - 1) * 100 : null;
  const uncategorised = spent - d.categories.reduce((s, c) => s + c.spent_cents, 0);
  const categories = d.categories.filter((c) => c.spent_cents !== 0 || c.monthly_budget_cents !== null);
  const biggest = Math.max(1, uncategorised, ...categories.map((c) => c.spent_cents));
  const empty = !d.history.length && !d.unpaid.length && !d.review.length && !spent && !previous;

  if (empty) return (
    <div className="max-w-2xl">
      <PageHeader title="Hoje">{formatDate(today)}</PageHeader>
      <Sheet><Empty title="Começa pela primeira fatura" action={<Link href="/capturar" className={buttonClass()}>Juntar fatura</Link>}>Tira uma foto. Depois vês aqui o que gastas, o que deves e o que subiu.</Empty></Sheet>
    </div>
  );

  return (
    <>
      <PageHeader title="Hoje">{formatDate(today)}</PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-2 lg:*:col-start-1">
        {calm && (
          <p role="status" className="rounded-md bg-ok-soft px-4 py-3 font-semibold text-ok">
            Está tudo em dia: nada por rever, nada vencido e nenhum preço subiu nos últimos 14 dias.
          </p>
        )}

        {d.review.length > 0 && (
          <section aria-labelledby="rever" className="rounded-lg bg-copy-soft p-4 text-copy-ink sm:p-6">
            <h2 id="rever" className="text-xl font-bold">{d.review.length === 1 ? "1 fatura por rever" : `${d.review.length} faturas por rever`}</h2>
            <p className="text-sm">Só contam depois de confirmares.</p>
            <ul className="mt-2">
              {d.review.slice(0, 3).map((i) => (
                <li key={i.id}>
                  <Link href={`/faturas/${i.id}`} className="flex min-h-12 items-center justify-between gap-3 py-1 font-semibold">
                    <span className="min-w-0 break-words">{i.supplier ?? "Fornecedor por escolher"}</span>
                    <span className="flex shrink-0 items-center gap-1">{formatEuro(i.total_cents)}<ChevronRight size={18} aria-hidden /></span>
                  </Link>
                </li>
              ))}
            </ul>
            {d.review.length > 3 && <Link href="/faturas?estado=por-rever" className="inline-flex min-h-11 items-center font-bold underline">Ver todas</Link>}
          </section>
        )}

        {rises.length > 0 && (
          <Sheet className="p-4 sm:p-6" aria-labelledby="subidas">
            <h2 id="subidas" className="text-xl font-bold text-alert">{rises.length === 1 ? "1 preço subiu" : `${rises.length} preços subiram`}</h2>
            <p className="text-sm text-ink-2">Últimos 14 dias. Custo a mais por mês, estimado pelas compras dos últimos 90 dias.</p>
            <ul className="mt-2 divide-y divide-rule">
              {rises.map((r) => (
                <li key={`${r.itemId}:${r.supplierId}`}>
                  <Link href={`/precos/${r.itemId}`} className="flex justify-between gap-3 py-3 hover:text-carbon">
                    <span className="min-w-0 break-words">
                      <strong>{r.item}</strong>
                      <span className="block text-sm text-ink-2">{r.supplier}</span>
                      <span className="block text-sm">{formatUnitPrice(r.before)} → <strong>{formatUnitPrice(r.now)}</strong>/{r.unit}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <strong className="text-alert">{formatPct(r.pct)}</strong>
                      {r.extraMonthCents > 0 && <span className="block text-sm">+{formatEuro(r.extraMonthCents)}/mês</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Sheet>
        )}

        <Sheet className="p-4 sm:p-6 lg:col-start-2! lg:row-span-3 lg:row-start-1" aria-labelledby="pagar">
          <h2 id="pagar" className="text-xl font-bold">A pagar</h2>
          {!overdue.length && !soon.length && <p className="mt-1 text-ink-2">Nada vencido nem a vencer nos próximos 7 dias.</p>}
          {overdue.length > 0 && <Bills title="Vencido" list={overdue} today={today} alert />}
          {soon.length > 0 && <Bills title="Próximos 7 dias" list={soon} today={today} />}
          <p className="mt-3 pt-3 text-sm text-ink-2 perforated">
            Total em dívida: <strong>{formatEuro(d.totals.owed_cents)}</strong>
            {credit > 0 && <> · Tens {formatEuro(credit)} em notas de crédito por usar.</>}
          </p>
        </Sheet>

        <Sheet className="p-4 sm:p-6" aria-labelledby="mes">
          <h2 id="mes" className="text-xl font-bold">Gasto este mês</h2>
          <p className="mt-1 text-3xl font-bold">{formatEuro(spent)}</p>
          <p className="text-ink-2">
            {delta === null ? "Sem gastos nos mesmos dias do mês passado." : (
              <><strong className={cn(delta > 0 ? "text-alert" : "text-ok")}>{formatPct(delta)}</strong> face a {formatEuro(previous)} de {formatDate(prev.from).slice(0, 5)} a {formatDate(prev.to).slice(0, 5)}.</>
            )}
          </p>
          <ul className="mt-4 space-y-3">
            {categories.map((c) => <Category key={c.id} name={c.name} spent={c.spent_cents} budget={c.monthly_budget_cents} biggest={biggest} />)}
            {uncategorised > 0 && <Category name="Sem categoria" spent={uncategorised} budget={null} biggest={biggest} />}
          </ul>
          <Link href="/definicoes" className="mt-2 inline-flex min-h-11 items-center font-semibold text-carbon">Mudar orçamentos</Link>
        </Sheet>
      </div>
    </>
  );
}

function Bills({ title, list, today, alert }: { title: string; list: InvoiceRow[]; today: string; alert?: boolean }) {
  const line = (i: InvoiceRow) => {
    const days = i.due_date ? daysBetween(today, i.due_date) : null;
    return (
      <li key={i.id}>
        <Link href={`/faturas/${i.id}`} className="flex justify-between gap-3 py-2 hover:text-carbon">
          <span className="min-w-0 break-words">
            <strong>{i.supplier}</strong>
            <span className={cn("block text-sm", alert ? "text-alert" : "text-ink-2")}>
              {days === null ? "Sem data de vencimento" : days < 0 ? `Venceu há ${-days} ${days === -1 ? "dia" : "dias"} (${formatDate(i.due_date!)})` : days === 0 ? "Vence hoje" : days === 1 ? "Vence amanhã" : `Vence a ${formatDate(i.due_date!)}`}
            </span>
          </span>
          <strong className="shrink-0">{formatEuro(i.outstanding_cents)}</strong>
        </Link>
      </li>
    );
  };
  return (
    <div className="mt-3">
      <h3 className={cn("flex justify-between gap-3 border-b border-rule pb-1 font-bold", alert && "text-alert")}><span>{title}</span><span>{formatEuro(sum(list))}</span></h3>
      <ul className="divide-y divide-rule">{list.slice(0, 5).map(line)}</ul>
      {list.length > 5 && (
        <details>
          <summary className="flex min-h-11 items-center font-semibold text-carbon">Ver mais {list.length - 5}</summary>
          <ul className="divide-y divide-rule">{list.slice(5).map(line)}</ul>
        </details>
      )}
    </div>
  );
}

function Category({ name, spent, budget, biggest }: { name: string; spent: number; budget: number | null; biggest: number }) {
  const over = budget !== null && spent > budget;
  const width = Math.min(100, Math.max(0, (spent / (budget ?? biggest)) * 100 || 0));
  return (
    <li>
      <p className="flex flex-wrap justify-between gap-x-3">
        <span className="font-semibold">{name}</span>
        <span>{formatEuro(spent)}{budget !== null && <span className="text-ink-2"> de {formatEuro(budget)}</span>}</span>
      </p>
      <div aria-hidden className="mt-1 h-2 rounded bg-sunk"><div className={cn("h-2 rounded", over ? "bg-alert" : "bg-carbon")} style={{ width: `${width}%` }} /></div>
      {over && <p className="text-sm font-semibold text-alert">Passou o orçamento em {formatEuro(spent - budget)}.</p>}
    </li>
  );
}

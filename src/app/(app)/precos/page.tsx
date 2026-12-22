import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Compare } from "@/components/charts/compare";
import { buttonClass, Empty, PageHeader, Sheet } from "@/components/ui";
import { addDays, todayInLisbon } from "@/domain/dates";
import { formatEuro, formatPct, formatUnitPrice } from "@/domain/money";
import { run } from "@/server/context";
import { listItems, purchaseHistory } from "@/server/queries";
import { dailyPoints } from "./series";

export const metadata: Metadata = { title: "Preços" };

export default async function Page() {
  const from = addDays(todayInLisbon(), -365);
  const { top, history } = await run(async (tx) => {
    const top = (await listItems(tx, from)).filter((i) => i.purchase_count > 0).slice(0, 10);
    return { top, history: await purchaseHistory(tx, { itemIds: top.map((i) => i.id), from }) };
  });
  const compare = top.map((i) => ({ id: i.id, name: i.name, unit: i.base_unit, points: dailyPoints(history.filter((h) => h.item_id === i.id)) }));
  return (
    <>
      <PageHeader title="Preços">Onde gastas mais, nos últimos 12 meses. Preços sem IVA.</PageHeader>
      {!top.length ? (
        <Sheet><Empty title="Ainda não há preços" action={<Link href="/capturar" className={buttonClass()}>Juntar fatura</Link>}>Confirma faturas com as linhas dos artigos e os preços aparecem aqui.</Empty></Sheet>
      ) : (
        <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <Sheet className="min-w-0 px-4">
            <h2 className="pt-4 text-xl font-bold">{top.length === 1 ? "1 artigo" : `Os ${top.length} que pesam mais`}</h2>
            <ol className="divide-y divide-rule">
              {top.map((i) => {
                const swing = i.min_price && i.max_price ? (i.max_price / i.min_price - 1) * 100 : 0;
                return (
                  <li key={i.id}>
                    <Link href={`/precos/${i.id}`} className="block py-3 hover:text-carbon">
                      <span className="flex justify-between gap-3 font-bold"><span className="min-w-0 break-words">{i.name}</span><span className="shrink-0">{formatEuro(i.spent_cents)}</span></span>
                      <span className="block text-sm">Último: <strong>{formatUnitPrice(i.last_price!)}</strong>/{i.base_unit} · média {formatUnitPrice(i.avg_price!)}</span>
                      <span className="block text-sm text-ink-2">
                        {swing > 0 ? `Entre ${formatUnitPrice(i.min_price!)} e ${formatUnitPrice(i.max_price!)} (${formatPct(swing)})` : "Preço sem mudanças"}
                        {" · "}{i.supplier_count === 1 ? "1 fornecedor" : `${i.supplier_count} fornecedores`}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </Sheet>
          <Sheet className="min-w-0 p-4 sm:p-6">
            <h2 className="mb-4 text-xl font-bold">Comparar</h2>
            <Suspense><Compare items={compare} /></Suspense>
          </Sheet>
        </div>
      )}
    </>
  );
}

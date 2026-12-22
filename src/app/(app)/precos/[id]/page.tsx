import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PriceChart } from "@/components/charts/price-chart";
import { Empty, Field, Input, PageHeader, Sheet } from "@/components/ui";
import { formatDate } from "@/domain/dates";
import { formatEuro, formatUnitPrice } from "@/domain/money";
import { perDelivery } from "@/domain/negotiation";
import { getArticle } from "@/server/catalog";
import { run } from "@/server/context";
import { purchaseHistory } from "@/server/queries";
import { ActionForm } from "../../definicoes/action-form";
import { dailyPoints } from "../series";
import { renameArticleAction } from "./actions";

export const metadata: Metadata = { title: "Artigo" };

export default async function Page({ params }: PageProps<"/precos/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { item, history } = await run(async (tx) => ({ item: await getArticle(tx, id), history: await purchaseHistory(tx, { itemIds: [id] }) }));
  if (!item) notFound();

  const deliveries = perDelivery(history);
  const suppliers = [...new Map(deliveries.map((d) => [d.supplier_id, d.supplier]))];
  const series = suppliers.map(([sid, name]) => ({ id: sid, name, points: dailyPoints(deliveries.filter((d) => d.supplier_id === sid)) }));
  // Compara o último preço de cada fornecedor: o que pagarias hoje.
  const latest = suppliers.map(([sid]) => deliveries.filter((d) => d.supplier_id === sid).at(-1)!).sort((a, b) => a.unit_price - b.unit_price);
  return (
    <div className="max-w-3xl">
      <Link href="/precos" className="inline-flex min-h-11 items-center font-semibold text-carbon">← Preços</Link>
      <PageHeader title={<span className="break-words">{item.name}</span>}>Preços por {item.baseUnit}, sem IVA.</PageHeader>
      <div className="space-y-6">
        {!deliveries.length ? <Sheet><Empty title="Ainda sem compras">Este artigo não está em nenhuma fatura confirmada.</Empty></Sheet> : (
          <>
            <Sheet className="p-4 sm:p-6">
              <h2 className="text-xl font-bold">{latest.length > 1 ? "Onde está mais barato" : "Último preço"}</h2>
              <ul className="mt-2 divide-y divide-rule">
                {latest.map((d, i) => (
                  <li key={d.supplier_id} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0 break-words">
                      <Link href={`/fornecedores/${d.supplier_id}`} className="font-semibold text-carbon">{d.supplier}</Link>
                      <span className="block text-sm text-ink-2">{latest.length > 1 && i === 0 && "Mais barato · "}{formatDate(d.date)}</span>
                    </span>
                    <strong className="shrink-0">{formatUnitPrice(d.unit_price)}</strong>
                  </li>
                ))}
              </ul>
            </Sheet>
            <Sheet className="p-4 sm:p-6">
              <h2 className="mb-3 text-xl font-bold">Evolução</h2>
              <PriceChart series={series} mode="eur" unit={item.baseUnit} label={`Preço de ${item.name} por fornecedor`} />
            </Sheet>
            <Sheet className="p-4 sm:p-6">
              <h2 className="text-xl font-bold">Compras</h2>
              <ul className="mt-2 divide-y divide-rule">
                {[...deliveries].reverse().map((d) => (
                  <li key={d.invoice_id}>
                    <Link href={`/faturas/${d.invoice_id}`} className="flex justify-between gap-3 py-2 hover:text-carbon">
                      <span className="min-w-0 break-words"><strong>{formatDate(d.date)}</strong><span className="block text-sm text-ink-2">{d.supplier} · {d.base_qty.toLocaleString("pt-PT", { maximumFractionDigits: 3 })} {d.base_unit}</span></span>
                      <span className="shrink-0 text-right"><strong>{formatUnitPrice(d.unit_price)}</strong><span className="block text-sm text-ink-2">{formatEuro(d.net_cents)}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Sheet>
          </>
        )}
        <Sheet className="p-4 sm:p-6">
          <h2 className="mb-3 text-xl font-bold">Mudar o nome</h2>
          <ActionForm action={renameArticleAction.bind(null, item.id)}>
            <Field label="Nome do artigo"><Input name="name" defaultValue={item.name} required maxLength={120} /></Field>
          </ActionForm>
        </Sheet>
      </div>
    </div>
  );
}

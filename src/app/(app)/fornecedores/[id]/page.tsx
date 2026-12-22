import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Field, Input, PageHeader, Select, Sheet, Tag } from "@/components/ui";
import { addDays, formatDate, todayInLisbon } from "@/domain/dates";
import { formatEuro, formatUnitPrice } from "@/domain/money";
import { negotiate, perDelivery } from "@/domain/negotiation";
import { getOrg, getSupplier, listCategories, supplierYear } from "@/server/catalog";
import { run } from "@/server/context";
import { listInvoices, listSuppliers, purchaseHistory, type InvoiceRow } from "@/server/queries";
import { ActionForm } from "../../definicoes/action-form";
import { saveSupplierAction } from "./actions";
import { CopyMessage } from "./copy-message";

export const metadata: Metadata = { title: "Fornecedor" };

export default async function Page({ params }: PageProps<"/fornecedores/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const today = todayInLisbon();
  const data = await run(async (tx) => {
    const supplier = await getSupplier(tx, id);
    if (!supplier) return null;
    const bought = await purchaseHistory(tx, { supplierId: id });
    return {
      supplier, bought,
      market: await purchaseHistory(tx, { itemIds: [...new Set(bought.map((b) => b.item_id))], from: addDays(today, -365) }),
      year: await supplierYear(tx, id, today),
      totals: (await listSuppliers(tx, today)).find((s) => s.id === id)!,
      invoices: await listInvoices(tx, { supplierId: id, today, limit: 100 }),
      categories: await listCategories(tx),
      org: await getOrg(tx),
    };
  });
  if (!data) notFound();
  const { supplier: s, totals, invoices, bought } = data;
  const n = negotiate({ supplierId: s.id, supplierName: s.name, restaurant: data.org.name, today, minPct: data.org.priceAlertPct, purchases: data.market, ...data.year });
  const deliveries = perDelivery(bought);
  const articles = [...new Set(deliveries.map((d) => d.item_id))]
    .map((itemId) => ({ last: deliveries.filter((d) => d.item_id === itemId).at(-1)!, cents: deliveries.filter((d) => d.item_id === itemId).reduce((sum, d) => sum + d.net_cents, 0) }))
    .sort((a, b) => b.cents - a.cents);

  return (
    <div className="max-w-3xl">
      <Link href="/fornecedores" className="inline-flex min-h-11 items-center font-semibold text-carbon">← Fornecedores</Link>
      <PageHeader title={<span className="break-words">{s.name}</span>}>
        {(s.phone || s.email) && (
          <p className="flex flex-wrap gap-x-4">
            {s.phone && <a href={`tel:${s.phone.replace(/[^+\d]/g, "")}`} className="inline-flex min-h-11 items-center font-semibold text-carbon">{s.phone}</a>}
            {s.email && <a href={`mailto:${s.email}`} className="inline-flex min-h-11 items-center break-all font-semibold text-carbon">{s.email}</a>}
          </p>
        )}
        <p>{s.paymentTermsDays === 0 ? "Pagamento a pronto." : `Pagamento a ${s.paymentTermsDays} dias.`}</p>
      </PageHeader>
      <div className="space-y-6">
        <Sheet className="grid grid-cols-2 gap-4 p-4 sm:p-6">
          <p><span className="block text-sm text-ink-2">{totals.owed_cents < 0 ? "A teu favor" : "Por pagar"}</span><strong className="text-2xl">{formatEuro(Math.abs(totals.owed_cents))}</strong></p>
          <p><span className="block text-sm text-ink-2">Gasto em 12 meses</span><strong className="text-2xl">{formatEuro(totals.spent_12m_cents)}</strong></p>
        </Sheet>

        <Sheet className="p-4 sm:p-6">
          <h2 className="text-xl font-bold">Negociar</h2>
          {n.message ? (
            <>
              <ul className="mt-3 list-disc space-y-2 pl-5">{n.arguments.map((a) => <li key={a.text} className="break-words">{a.text}</li>)}</ul>
              <div className="mt-4 pt-4 perforated"><CopyMessage message={n.message} /></div>
            </>
          ) : <p className="mt-2 text-ink-2">Ainda não há dados suficientes para argumentar. Volta depois de mais faturas.</p>}
        </Sheet>

        <Sheet className="p-4 sm:p-6">
          <h2 className="text-xl font-bold">Faturas</h2>
          {!invoices.length && <p className="mt-2 text-ink-2">Sem faturas.</p>}
          <ul className="divide-y divide-rule">
            {invoices.slice(0, 8).map((i) => <InvoiceLine key={i.id} i={i} today={today} />)}
          </ul>
          {invoices.length > 8 && (
            <details>
              <summary className="flex min-h-11 items-center font-semibold text-carbon">Ver mais {invoices.length - 8}</summary>
              <ul className="divide-y divide-rule">{invoices.slice(8).map((i) => <InvoiceLine key={i.id} i={i} today={today} />)}</ul>
            </details>
          )}
        </Sheet>

        <Sheet className="p-4 sm:p-6">
          <h2 className="text-xl font-bold">Artigos comprados</h2>
          {!articles.length && <p className="mt-2 text-ink-2">Ainda sem artigos.</p>}
          <ul className="divide-y divide-rule">
            {articles.map(({ last, cents }) => (
              <li key={last.item_id}>
                <Link href={`/precos/${last.item_id}`} className="flex justify-between gap-3 py-2 hover:text-carbon">
                  <span className="min-w-0 break-words"><strong>{last.item}</strong><span className="block text-sm text-ink-2">Último: {formatUnitPrice(last.unit_price)}/{last.base_unit} em {formatDate(last.date)}</span></span>
                  <span className="shrink-0 text-right">{formatEuro(cents)}<span className="block text-sm text-ink-2">sem IVA</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </Sheet>

        <Sheet className="p-4 sm:p-6">
          <h2 className="mb-3 text-xl font-bold">Contactos e condições</h2>
          <ActionForm action={saveSupplierAction.bind(null, s.id)}>
            <Field label="Nome"><Input name="name" defaultValue={s.name} required maxLength={120} /></Field>
            <Field label="NIF"><Input name="nif" defaultValue={s.nif ?? ""} inputMode="numeric" maxLength={9} /></Field>
            <Field label="Email"><Input type="email" name="email" defaultValue={s.email ?? ""} /></Field>
            <Field label="Telefone"><Input type="tel" name="phone" defaultValue={s.phone ?? ""} /></Field>
            <Field label="Prazo de pagamento (dias)" hint="Vale para as próximas faturas."><Input type="number" name="paymentTermsDays" defaultValue={s.paymentTermsDays} min={0} max={365} required /></Field>
            <Field label="Categoria habitual">
              <Select name="categoryId" defaultValue={s.categoryId ?? ""}>
                <option value="">Sem categoria</option>
                {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
          </ActionForm>
        </Sheet>
      </div>
    </div>
  );
}

function InvoiceLine({ i, today }: { i: InvoiceRow; today: string }) {
  return (
    <li>
      <Link href={`/faturas/${i.id}`} className="flex justify-between gap-3 py-2 hover:text-carbon">
        <span className="min-w-0 break-words">
          <strong>{i.doc_type} {i.number?.replace(/^(FT|NC|FS|FR|ND) /, "") ?? "sem número"}</strong>
          <span className="block text-sm text-ink-2">{i.issue_date ? formatDate(i.issue_date) : "Sem data"}</span>
        </span>
        <span className="shrink-0 text-right">
          <strong>{i.doc_type === "NC" ? "-" : ""}{formatEuro(i.total_cents)}</strong>
          <span className="block">
            {i.status === "review" ? <Tag tone="wait">Por rever</Tag>
              : i.doc_type === "NC" ? <Tag>Crédito</Tag>
              : i.outstanding_cents === 0 ? <Tag tone="ok">Paga</Tag>
              : i.due_date && i.due_date < today ? <Tag tone="alert">Vencida</Tag>
              : <Tag>Por pagar</Tag>}
          </span>
        </span>
      </Link>
    </li>
  );
}

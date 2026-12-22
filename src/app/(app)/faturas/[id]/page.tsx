import { and, eq, inArray } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Confirmed, type ConfirmedInvoice } from "@/components/invoice/confirmed";
import { DocumentView } from "@/components/invoice/document-view";
import { Duplicates, type Match } from "@/components/invoice/duplicates";
import { DOC_LABELS, isUuid } from "@/components/invoice/logic";
import { ReviewForm } from "@/components/invoice/review-form";
import { buttonClass, Notice, PageHeader } from "@/components/ui";
import type { Tx } from "@/db/client";
import { categories, documents, invoices, organizations, payments, suppliers, type ExtractionInfo } from "@/db/schema";
import { todayInLisbon } from "@/domain/dates";
import { formatPct, formatUnitPrice } from "@/domain/money";
import { run } from "@/server/context";
import { findDuplicates, outstandingCents } from "@/server/invoices";
import { listInvoices, priceRises } from "@/server/queries";
import { formOptions, invoiceLinesOf, toForm } from "../data";

export const metadata: Metadata = { title: "Fatura" };

const docMeta = { id: documents.id, mime: documents.mime, filename: documents.filename };

async function load(tx: Tx, id: string, today: string, justConfirmed: boolean) {
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, id));
  if (!inv) return null;
  const [supplier] = inv.supplierId ? await tx.select({ name: suppliers.name }).from(suppliers).where(eq(suppliers.id, inv.supplierId)) : [];
  const [doc] = inv.documentId ? await tx.select(docMeta).from(documents).where(eq(documents.id, inv.documentId)) : [];
  const lines = await invoiceLinesOf(tx, id);
  const base = { inv, supplier: supplier?.name ?? null, doc: doc ?? null };

  if (inv.status === "review") {
    const dups = await findDuplicates(tx, id);
    const others = dups.length ? await tx.select({ id: invoices.id, supplier: suppliers.name, doc: docMeta })
      .from(invoices).leftJoin(suppliers, eq(suppliers.id, invoices.supplierId)).leftJoin(documents, eq(documents.id, invoices.documentId))
      .where(inArray(invoices.id, dups.map((d) => d.invoice.id))) : [];
    const matches: Match[] = dups.map((d) => {
      const o = others.find((x) => x.id === d.invoice.id);
      return { id: d.invoice.id, reason: d.reason, status: d.invoice.status, number: d.invoice.number, issueDate: d.invoice.issueDate, totalCents: d.invoice.totalCents, supplier: o?.supplier ?? null, doc: o?.doc ?? null };
    });
    return { ...base, review: { form: toForm(inv, lines), options: await formOptions(tx), matches } };
  }

  const [org] = await tx.select({ pct: organizations.priceAlertPct }).from(organizations);
  // Todas as variações desta fatura (−100% é o mínimo possível).
  const changes = inv.status === "confirmed" && inv.issueDate ? await priceRises(tx, { from: inv.issueDate, minPct: -100, invoiceId: id }) : [];
  const options = await formOptions(tx);
  const [category] = inv.categoryId ? await tx.select({ name: categories.name }).from(categories).where(eq(categories.id, inv.categoryId)) : [];
  const link = { id: invoices.id, number: invoices.number, totalCents: invoices.totalCents };
  const view: ConfirmedInvoice = {
    id, status: inv.status, docType: inv.docType, number: inv.number, issueDate: inv.issueDate, dueDate: inv.dueDate,
    netCents: inv.netCents, vatCents: inv.vatCents, totalCents: inv.totalCents, notes: inv.notes,
    supplier: base.supplier, category: category?.name ?? null, outstandingCents: await outstandingCents(tx, inv),
    lines: lines.map((l) => {
      const item = options.items.find((x) => x.id === l.itemId);
      const change = changes.find((c) => (c as typeof c & { position: number }).position === l.position);
      return {
        id: l.id, description: l.description, quantity: l.quantity, unit: l.unit, netCents: l.netCents,
        item: item?.name ?? null, baseUnit: item?.baseUnit ?? null,
        price: l.factor && l.quantity > 0 && l.netCents > 0 ? l.netCents / 100 / (l.quantity * l.factor) : null,
        changePct: change?.change_pct ?? null, previousPrice: change?.previous_price ?? null,
      };
    }),
    payments: await tx.select({ id: payments.id, amountCents: payments.amountCents, paidOn: payments.paidOn, method: payments.method }).from(payments).where(eq(payments.invoiceId, id)).orderBy(payments.paidOn),
    credits: await tx.select(link).from(invoices).where(and(eq(invoices.creditedInvoiceId, id), eq(invoices.status, "confirmed"))),
    credited: inv.creditedInvoiceId ? (await tx.select(link).from(invoices).where(eq(invoices.id, inv.creditedInvoiceId)))[0] ?? null : null,
  };

  let after = null;
  if (justConfirmed && inv.status === "confirmed") {
    const rises = inv.issueDate ? await priceRises(tx, { from: inv.issueDate, minPct: org.pct, invoiceId: id }) : [];
    const queue = await listInvoices(tx, { state: "review", today });
    after = { rises, next: queue[0]?.id ?? null, left: queue.length };
  }
  return { ...base, view, after };
}

export default async function InvoicePage({ params, searchParams }: PageProps<"/faturas/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const justConfirmed = (await searchParams).confirmada === "1";
  const today = todayInLisbon();
  const data = await run((tx) => load(tx, id, today, justConfirmed));
  if (!data) notFound();
  const { inv, supplier, doc } = data;
  const title = supplier ?? (inv.status === "review" ? "Fatura por rever" : DOC_LABELS[inv.docType]);

  return (
    <>
      <Link href={inv.status === "review" ? "/faturas?estado=por-rever" : "/faturas"} className={buttonClass("quiet", "mb-2 !px-0")}>← Faturas</Link>
      <PageHeader title={title}>{inv.status === "review" ? "Confere e confirma. Só depois conta." : `${DOC_LABELS[inv.docType]}${inv.number ? ` ${inv.number}` : ""}`}</PageHeader>

      {"after" in data && data.after && (
        <Notice tone="ok" className="mb-4">
          <p className="text-lg font-semibold">Confirmada.</p>
          {data.after.rises.length > 0 ? (
            <div className="mt-2 rounded-md bg-alert-soft px-3 py-2 text-alert">
              <p className="font-semibold">Subiram de preço nesta fatura:</p>
              <ul>{data.after.rises.map((r, k) => <li key={k}>{r.item}: {formatUnitPrice(r.previous_price)} → {formatUnitPrice(r.unit_price)}/{r.base_unit} ({formatPct(r.change_pct)})</li>)}</ul>
            </div>
          ) : <p>Nenhum preço subiu acima do teu limite de alerta.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {data.after.next
              ? <Link href={`/faturas/${data.after.next}`} className={buttonClass("primary")}>Rever a próxima ({data.after.left})</Link>
              : <Link href="/faturas" className={buttonClass("primary")}>Ver faturas</Link>}
            {!data.after.next && <span className="self-center">Não há mais por rever.</span>}
          </div>
        </Notice>
      )}

      {"review" in data && data.review && data.review.matches.length > 0 && (
        <Duplicates mine={{ supplier, number: inv.number, issueDate: inv.issueDate, totalCents: inv.totalCents, doc }} matches={data.review.matches} />
      )}
      {"review" in data && inv.extraction && <Extraction info={inv.extraction} />}

      <div className={doc ? "grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start" : "mx-auto max-w-3xl"}>
        {doc && <DocumentView doc={doc} />}
        {"review" in data && data.review ? (
          <ReviewForm
            // A chave repõe o formulário com o que ficou guardado.
            key={JSON.stringify([data.review.form, supplier])}
            id={id}
            initial={data.review.form}
            options={data.review.options}
            duplicate={data.review.matches.some((m) => m.status === "confirmed" && m.reason === "number") ? "blocked" : data.review.matches.some((m) => m.status === "confirmed") ? "suspect" : null}
          />
        ) : "view" in data && data.view && <Confirmed invoice={data.view} today={today} />}
      </div>
    </>
  );
}

const HEADER: Record<ExtractionInfo["header"], string> = {
  qr: "Número, data e valores: lidos do código QR da fatura.",
  ai: "Número, data e valores: lidos por IA. Confirma-os no documento.",
  none: "Número, data e valores: não foram lidos. Preenche-os.",
};
const LINE_SOURCE: Record<ExtractionInfo["lines"], string> = {
  ai: "Linhas: lidas por IA. Confere quantidades e valores.",
  sample: "Linhas: dados de exemplo.",
  none: "Linhas: não foram lidas.",
};

function Extraction({ info }: { info: ExtractionInfo }) {
  return (
    <Notice tone={info.warnings.length || info.header === "none" ? "wait" : "info"} className="mb-4 text-sm">
      <p>{HEADER[info.header]} {LINE_SOURCE[info.lines]}</p>
      {info.warnings.length > 0 && <ul className="mt-1 list-disc pl-5 font-semibold">{info.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
    </Notice>
  );
}

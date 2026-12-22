import Link from "next/link";
import { voidAction } from "@/app/(app)/faturas/actions";
import { buttonClass, Notice, Sheet, Tag } from "@/components/ui";
import { formatDate } from "@/domain/dates";
import type { PaymentInput } from "@/domain/invoice-input";
import { formatEuro, formatPct, formatUnitPrice } from "@/domain/money";
import { DOC_LABELS, dueLabel, numberText, type DocType } from "./logic";
import { Payments } from "./payments";
import { TwoStep } from "./two-step";

export type ConfirmedInvoice = {
  id: string; status: "confirmed" | "void"; docType: DocType; number: string | null; issueDate: string | null; dueDate: string | null;
  netCents: number; vatCents: number; totalCents: number; notes: string | null; supplier: string | null; category: string | null;
  outstandingCents: number;
  lines: { id: string; description: string; quantity: number; unit: string; netCents: number; item: string | null; price: number | null; baseUnit: string | null; changePct: number | null; previousPrice: number | null }[];
  payments: { id: string; amountCents: number; paidOn: string; method: PaymentInput["method"] }[];
  credits: { id: string; number: string | null; totalCents: number }[];
  credited: { id: string; number: string | null; totalCents: number } | null;
};

export function Confirmed({ invoice: i, today }: { invoice: ConfirmedInvoice; today: string }) {
  const nc = i.docType === "NC";
  const facts = [
    ["Fornecedor", i.supplier ?? "Sem fornecedor"], ["Tipo", DOC_LABELS[i.docType]], ["Número", i.number ?? "Sem número"],
    ["Data", i.issueDate ? formatDate(i.issueDate) : "Sem data"], ["Vence em", !nc && i.dueDate ? formatDate(i.dueDate) : null],
    ["Categoria", i.category ?? "Sem categoria"], ["Sem IVA", formatEuro(i.netCents)], ["IVA", formatEuro(i.vatCents)],
  ] as const;
  return (
    <div className="min-w-0 space-y-4">
      <Sheet className="p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-3xl font-bold">{formatEuro(i.totalCents)}</p>
          {i.status === "void" ? <Tag tone="alert">Anulada</Tag>
            : nc ? <Tag tone="info">Nota de crédito</Tag>
            : i.outstandingCents === 0 ? <Tag tone="ok">Paga</Tag>
            : <Tag tone={i.dueDate && i.dueDate < today ? "alert" : "wait"}>Faltam {formatEuro(i.outstandingCents)}{i.dueDate && ` · ${dueLabel(i.dueDate, today)}`}</Tag>}
        </div>
        <dl className="perforated mt-3 grid grid-cols-2 gap-3 pt-3 sm:grid-cols-4">
          {facts.filter(([, v]) => v !== null).map(([k, v]) => <div key={k}><dt className="text-sm text-ink-2">{k}</dt><dd className="font-semibold break-words">{v}</dd></div>)}
        </dl>
        {i.notes && <p className="mt-3 text-ink-2">{i.notes}</p>}
      </Sheet>

      {i.lines.length > 0 && (
        <Sheet aria-labelledby="linhas">
          <h2 id="linhas" className="px-4 py-2 font-semibold">Linhas</h2>
          <ul className="divide-y divide-rule border-t border-rule">
            {i.lines.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 px-4 py-2">
                <div className="min-w-0">
                  <p className="font-medium break-words">{l.description}</p>
                  <p className="text-sm text-ink-2">{numberText(l.quantity)} {l.unit}{l.item && <> · {l.item}{l.price !== null && ` a ${formatUnitPrice(l.price)}/${l.baseUnit}`}</>}</p>
                  {l.changePct !== null && Math.abs(l.changePct) >= 0.05 && <Tag tone={l.changePct > 0 ? "alert" : "ok"}>{formatPct(l.changePct)} (antes {formatUnitPrice(l.previousPrice!)})</Tag>}
                </div>
                <p className="shrink-0 font-semibold">{formatEuro(l.netCents)}</p>
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      {nc && (i.credited
        ? <Notice tone="info">Credita a fatura <Link className="underline" href={`/faturas/${i.credited.id}`}>{i.credited.number ?? "sem número"}</Link> de {formatEuro(i.credited.totalCents)}.</Notice>
        : <Notice tone="info">Não está associada a nenhuma fatura.</Notice>)}
      {i.credits.length > 0 && (
        <Sheet aria-labelledby="creditos" className="p-4">
          <h2 id="creditos" className="font-semibold">Notas de crédito</h2>
          <ul>{i.credits.map((c) => <li key={c.id}><Link href={`/faturas/${c.id}`} className={buttonClass("quiet", "!px-0")}>{c.number ?? "Sem número"} · −{formatEuro(c.totalCents)}</Link></li>)}</ul>
        </Sheet>
      )}

      {i.status === "confirmed" && !nc && <Payments invoiceId={i.id} payments={i.payments} outstandingCents={i.outstandingCents} today={today} />}
      {i.status === "confirmed" && <TwoStep label="Anular fatura" question="Anular? Deixa de contar para despesa, dívida e preços." confirmLabel="Sim, anular" action={voidAction.bind(null, i.id)} />}
    </div>
  );
}

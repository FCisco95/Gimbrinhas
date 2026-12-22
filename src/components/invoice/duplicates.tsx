import Link from "next/link";
import { buttonClass, Sheet, Tag } from "@/components/ui";
import { formatDate } from "@/domain/dates";
import { formatEuro } from "@/domain/money";
import { normalizeDocNumber } from "@/domain/text";
import type { DuplicateReason } from "@/domain/duplicates";
import { cn } from "@/lib/cn";
import { DocumentView, type Doc } from "./document-view";

export type Side = { supplier: string | null; number: string | null; issueDate: string | null; totalCents: number; doc: Doc | null };
export type Match = Side & { id: string; reason: DuplicateReason; status: "review" | "confirmed" | "void" };

const REASONS: Record<DuplicateReason, string> = {
  number: "Mesmo número do mesmo fornecedor.",
  file: "É exatamente o mesmo ficheiro.",
  amount: "Mesmo fornecedor, mesmo valor e datas muito próximas.",
};

export function Duplicates({ mine, matches }: { mine: Side; matches: Match[] }) {
  return (
    <section aria-labelledby="repetida" className="mb-6 rounded-lg border-2 border-alert">
      <div role="alert" className="bg-alert-soft px-4 py-3 text-alert">
        <h2 id="repetida" className="text-xl font-bold">Atenção: esta fatura parece repetida</h2>
        <p>Compara antes de confirmar, para não pagares duas vezes.</p>
      </div>
      <div className="space-y-4 p-3">
        {matches.map((m) => {
          const rows = [
            ["Fornecedor", mine.supplier ?? "Por escolher", m.supplier ?? "Por escolher", mine.supplier !== m.supplier],
            ["Número", mine.number ?? "Sem número", m.number ?? "Sem número", normalizeDocNumber(mine.number ?? "") !== normalizeDocNumber(m.number ?? "")],
            ["Data", mine.issueDate ? formatDate(mine.issueDate) : "Sem data", m.issueDate ? formatDate(m.issueDate) : "Sem data", mine.issueDate !== m.issueDate],
            ["Total", formatEuro(mine.totalCents), formatEuro(m.totalCents), mine.totalCents !== m.totalCents],
          ] as const;
          return (
            <Sheet key={m.id} className="p-3">
              <p className="mb-2 font-semibold">{REASONS[m.reason]} <Tag tone={m.status === "confirmed" ? "info" : "wait"}>{m.status === "confirmed" ? "A outra está confirmada" : "A outra está por rever"}</Tag></p>
              <table className="w-full text-sm">
                <thead><tr className="text-left"><th className="w-24 py-1"><span className="sr-only">Campo</span></th><th className="py-1">Esta</th><th className="py-1">A outra</th></tr></thead>
                <tbody>
                  {rows.map(([label, a, b, differs]) => (
                    <tr key={label} className={cn("border-t border-rule align-top", differs && "bg-copy-soft text-copy-ink")}>
                      <th scope="row" className="py-1.5 pr-2 text-left font-medium">{label}{differs && <span className="block text-xs font-bold">diferente</span>}</th>
                      <td className="py-1.5 pr-2 break-words">{a}</td><td className="py-1.5 break-words">{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {m.doc && <div className="mt-3 grid gap-3 md:grid-cols-2">
                {mine.doc ? <DocumentView doc={mine.doc} label="o documento desta" /> : <p className="text-ink-2">Esta não tem documento.</p>}
                <DocumentView doc={m.doc} label="o documento da outra" />
              </div>}
              <Link href={`/faturas/${m.id}`} className={buttonClass("quiet", "mt-2")}>Abrir a outra</Link>
            </Sheet>
          );
        })}
      </div>
    </section>
  );
}

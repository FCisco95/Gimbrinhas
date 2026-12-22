import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { Button, buttonClass, Field, Input, Notice, PageHeader, Sheet } from "@/components/ui";
import { addDays, addMonths, formatDate, isIsoDate, monthStart, todayInLisbon } from "@/domain/dates";
import { run } from "@/server/context";
import { exportSummary } from "@/server/export";

export const metadata: Metadata = { title: "Contabilista" };

function presets(today: string) {
  const thisMonth = monthStart(today);
  const q = Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1;
  const quarter = `${today.slice(0, 4)}-${String(q).padStart(2, "0")}-01`;
  return [
    { label: "Mês passado", de: addMonths(thisMonth, -1), ate: addDays(thisMonth, -1) },
    { label: "Este mês", de: thisMonth, ate: today },
    { label: "Trimestre passado", de: addMonths(quarter, -3), ate: addDays(quarter, -1) },
  ];
}

export default async function Page({ searchParams }: PageProps<"/exportar">) {
  const p = await searchParams;
  const options = presets(todayInLisbon());
  const valid = (v: unknown): v is string => typeof v === "string" && isIsoDate(v);
  const from = valid(p.de) ? p.de : options[0].de;
  const to = valid(p.ate) ? p.ate : options[0].ate;
  const ok = from <= to;
  const s = ok ? await run((tx) => exportSummary(tx, from, to)) : null;
  const withoutInvoice = s ? s.noFile - s.recurringNoFile : 0;
  return (
    <div className="max-w-2xl">
      <PageHeader title="Contabilista">Um ZIP com as faturas do período, por categoria, e um resumo para o Excel.</PageHeader>
      <Sheet className="space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap gap-2">
          {options.map((o) => (
            <Link key={o.label} href={`/exportar?de=${o.de}&ate=${o.ate}`} aria-current={o.de === from && o.ate === to ? "true" : undefined}
              className={buttonClass("secondary", o.de === from && o.ate === to ? "border-carbon bg-carbon-soft text-carbon" : undefined)}>{o.label}</Link>
          ))}
        </div>
        <form method="get" action="/exportar" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="De"><Input key={from} type="date" name="de" defaultValue={from} required /></Field>
          <Field label="Até"><Input key={to} type="date" name="ate" defaultValue={to} required /></Field>
          <Button type="submit" variant="secondary">Ver período</Button>
        </form>

        {!s ? <Notice tone="alert">A data de início é depois do fim. Troca-as.</Notice> : (
          <div className="space-y-3 pt-4 perforated">
            <p className="text-lg"><strong>{s.count}</strong> {s.count === 1 ? "fatura confirmada" : "faturas confirmadas"} de {formatDate(from)} a {formatDate(to)}.</p>
            {withoutInvoice > 0 && <Notice>{withoutInvoice === 1 ? "1 fatura não tem ficheiro." : `${withoutInvoice} faturas não têm ficheiro.`} Vão no resumo, mas sem documento.</Notice>}
            {s.recurringNoFile > 0 && <p className="text-ink-2">{s.recurringNoFile === 1 ? "1 despesa recorrente sem ficheiro" : `${s.recurringNoFile} despesas recorrentes sem ficheiro`} (vai só no resumo).</p>}
            {s.count > 0
              ? <a href={`/api/exportar?de=${from}&ate=${to}`} download className={buttonClass("primary", "w-full sm:w-auto")}><Download size={18} aria-hidden />Descarregar ZIP</a>
              : <p className="text-ink-2">Não há nada para exportar neste período.</p>}
          </div>
        )}
      </Sheet>
    </div>
  );
}

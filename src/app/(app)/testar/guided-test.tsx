"use client";

import { Check, CircleHelp, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setGuided, useGuided } from "@/components/guided/store";
import { Button, buttonClass, inputClass, Sheet } from "@/components/ui";
import { EMPTY_GUIDED, GUIDED_TASKS, guidedReport, nextTask, type Outcome } from "@/domain/guided-test";
import { cn } from "@/lib/cn";

// Só no browser: no servidor, o zxing e o pdf.js têm de ficar fora do bundle (next.config.ts).
const OwnInvoices = dynamic(() => import("./own-invoices").then((m) => m.OwnInvoices), { ssr: false, loading: () => <p className="mt-4 text-ink-2">A preparar…</p> });

const OUTCOMES: Record<Outcome, { icon: typeof Check; text: string; className: string }> = {
  ok: { icon: Check, text: "Respondido", className: "text-ok" },
  hint: { icon: CircleHelp, text: "Com ajuda", className: "text-copy-ink" },
  fail: { icon: X, text: "Não deu", className: "text-alert" },
};

export function GuidedTest() {
  const guided = useGuided();
  const router = useRouter();
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const [round, setRound] = useState(0);
  const [asking, setAsking] = useState(false);
  const s = guided ?? EMPTY_GUIDED;
  const done = Object.keys(s.results).length;
  const allDone = done === GUIDED_TASKS.length;
  const started = done > 0 || s.note !== "" || Object.values(s.invoices).some(Boolean);
  const report = guidedReport(s);

  function start() {
    setGuided((x) => ({ ...x, ...nextTask(x.results), startedAt: Date.now(), hinted: false }));
    router.push("/hoje");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  }
  function restart() {
    setGuided(() => EMPTY_GUIDED);
    setCopied(null);
    setAsking(false);
    setRound((r) => r + 1);
  }

  return (
    <div className="space-y-6">
      <Sheet className="p-4 sm:p-6" aria-labelledby="passo-1">
        <h2 id="passo-1" className="text-xl font-bold">1. Cinco tarefas na app</h2>
        <p className="mt-1 text-ink-2">Um restaurante inventado, cinco perguntas. A tarefa fica sempre em cima, a amarelo. Se te perderes, a culpa é da app: é isso que queremos saber.</p>
        {done > 0 && (
          <ol className="mt-3 divide-y divide-rule">
            {GUIDED_TASKS.map((t) => {
              const o = s.results[t.id] && OUTCOMES[s.results[t.id].outcome];
              return (
                <li key={t.id} className="flex items-start justify-between gap-3 py-2">
                  <span>{t.title}</span>
                  {o ? <span className={cn("flex shrink-0 items-center gap-1 text-sm font-semibold", o.className)}><o.icon size={16} aria-hidden />{o.text}</span> : <span className="shrink-0 text-sm text-ink-2">Por fazer</span>}
                </li>
              );
            })}
          </ol>
        )}
        {!allDone && <Button className="mt-4 min-h-12 w-full sm:w-auto" disabled={!guided} onClick={start}>{done || s.current !== null ? "Continuar" : "Começar"}</Button>}
      </Sheet>

      <Sheet className="p-4 sm:p-6" aria-labelledby="passo-2">
        {allDone && <p className="mb-2 font-semibold text-ok">Tarefas feitas. Agora as tuas faturas.</p>}
        <h2 id="passo-2" className="scroll-mt-[-10rem] text-xl font-bold">2. As tuas faturas</h2>
        <p className="mt-1 text-ink-2">Experimenta com faturas verdadeiras, quantas quiseres. São lidas neste aparelho: não são enviadas nem guardadas.</p>
        <OwnInvoices key={round} tested={Object.values(s.invoices).reduce((a, b) => a + b, 0)} />
      </Sheet>

      <Sheet className="p-4 sm:p-6" aria-labelledby="passo-3">
        <h2 id="passo-3" className="text-xl font-bold">3. Manda o resultado</h2>
        <label className="mt-2 block">
          <span className="mb-1 block font-semibold">O que te faz falta para usares isto todos os dias?</span>
          <textarea rows={3} maxLength={1000} className={cn(inputClass, "py-2")} value={s.note} onChange={(e) => setGuided((x) => ({ ...x, note: e.target.value }))} />
        </label>
        <div className="mt-4 flex flex-wrap gap-2">
          <p className="w-full text-ink-2">Toca no botão e escolhe, no WhatsApp, a pessoa que te mandou este link.</p>
          <a href={`https://wa.me/?text=${encodeURIComponent(report)}`} target="_blank" rel="noreferrer" className={buttonClass("primary", "min-h-12 w-full sm:w-auto")}>Mandar por WhatsApp</a>
          <Button variant="secondary" className="min-h-12 flex-1 sm:flex-none" onClick={copy}>{copied === "yes" ? "Copiado" : "Copiar texto"}</Button>
        </div>
        <details open={copied === "no" || undefined} className="mt-2">
          <summary className="flex min-h-11 items-center font-semibold text-brand">Ver o que vai ser enviado</summary>
          <p className="whitespace-pre-wrap rounded-md bg-sunk p-3 text-sm">{report}</p>
        </details>
      </Sheet>

      {started && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-ink-2">
          {asking ? (
            <><span>Apaga o que fizeste neste teste.</span><Button variant="danger" onClick={restart}>Apagar tudo</Button><Button variant="quiet" onClick={() => setAsking(false)}>Voltar</Button></>
          ) : <Button variant="quiet" onClick={() => setAsking(true)}>Fazer o teste de novo</Button>}
        </div>
      )}
    </div>
  );
}

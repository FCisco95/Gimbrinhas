"use client";

import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { PriceChart, type Mode, type Series } from "./price-chart";

export type CompareItem = { id: string; name: string; unit: string; points: { date: string; value: number }[] };
const MAX = 5;

/** Comparação de até 5 artigos. A escolha fica no endereço (?artigos=…&ver=eur). */
export function Compare({ items }: { items: CompareItem[] }) {
  const params = useSearchParams();
  const raw = params.get("artigos");
  const selected = raw === null
    ? items.slice(0, 3).map((i) => i.id)
    : raw.split(",").filter((id) => items.some((i) => i.id === id)).slice(0, MAX);
  const chosen = selected.map((id) => items.find((i) => i.id === id)!);
  const sameUnit = new Set(chosen.map((i) => i.unit)).size === 1;
  const mode: Mode = params.get("ver") === "eur" && sameUnit ? "eur" : "pct";

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    window.history.replaceState(null, "", `?${next.toString().replaceAll("%2C", ",")}`);
  };
  const series: Series[] = chosen.map((i) => ({
    id: i.id, name: i.name,
    points: mode === "eur" ? i.points : i.points.map((p) => ({ date: p.date, value: (p.value / i.points[0].value - 1) * 100 })),
  }));

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Artigos no gráfico (até {MAX})</legend>
        <div className="flex flex-wrap gap-2">
          {items.map((i) => {
            const on = selected.includes(i.id);
            const full = !on && selected.length >= MAX;
            return (
              <label key={i.id} className={cn("flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-semibold", on ? "border-carbon bg-carbon-soft text-carbon" : "border-rule", full ? "opacity-50" : "cursor-pointer")}>
                <input type="checkbox" className="size-4 accent-[var(--carbon)]" checked={on} disabled={full}
                  onChange={() => update("artigos", (on ? selected.filter((id) => id !== i.id) : [...selected, i.id]).join(","))} />
                {i.name}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div role="group" aria-label="Unidade do gráfico" className="flex flex-wrap gap-2">
        {([["pct", "Variação %"], ["eur", "€ por unidade"]] as const).map(([value, text]) => (
          <button key={value} type="button" aria-pressed={mode === value} disabled={value === "eur" && !sameUnit} onClick={() => update("ver", value)}
            className={cn("min-h-11 rounded-md border px-3 text-sm font-semibold disabled:opacity-50", mode === value ? "border-carbon bg-carbon text-carbon-ink" : "border-rule")}>{text}</button>
        ))}
      </div>
      {!sameUnit && chosen.length > 1 && <p className="text-sm text-ink-2">Para ver em €, escolhe artigos com a mesma unidade.</p>}
      {series.length
        ? <PriceChart series={series} mode={mode} unit={chosen[0].unit} label={`Preço de ${chosen.map((i) => i.name).join(", ")}`} />
        : <p className="py-8 text-center text-ink-2">Escolhe pelo menos um artigo.</p>}
    </div>
  );
}

"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDate } from "@/domain/dates";
import { formatPct, formatUnitPrice } from "@/domain/money";
import { cn } from "@/lib/cn";

/** Cada série tem cor, traço e forma próprios: lê-se sem depender da cor. */
export const seriesPalette =
  "[--s1:#2438a8] [--s2:#b4530a] [--s3:#0f7a55] [--s4:#a3246b] [--s5:#4c5775] dark:[--s1:#9fb0ff] dark:[--s2:#ffab5e] dark:[--s3:#5fd6a6] dark:[--s4:#ff8fc7] dark:[--s5:#c3cbe0]";
const DASHES = ["", "8 4", "2 3", "10 3 2 3", "5 5"];
const color = (i: number) => `var(--s${(i % 5) + 1})`;

export function Marker({ index, cx = 0, cy = 0 }: { index: number; cx?: number; cy?: number }) {
  const p = { fill: color(index), stroke: "var(--paper)", strokeWidth: 1 };
  switch (index % 5) {
    case 0: return <circle cx={cx} cy={cy} r={4.5} {...p} />;
    case 1: return <rect x={cx - 4} y={cy - 4} width={8} height={8} {...p} />;
    case 2: return <path d={`M${cx} ${cy - 5.5}L${cx + 5} ${cy + 4}H${cx - 5}Z`} {...p} />;
    case 3: return <path d={`M${cx} ${cy - 6}L${cx + 6} ${cy}L${cx} ${cy + 6}L${cx - 6} ${cy}Z`} {...p} />;
    default: return <path d={`M${cx - 5} ${cy - 2}h3v-3h4v3h3v4h-3v3h-4v-3h-3z`} {...p} />;
  }
}

/** Amostra para a legenda: o mesmo traço e a mesma forma do gráfico. */
export const Swatch = ({ index }: { index: number }) => (
  <svg width="32" height="14" aria-hidden className="shrink-0">
    <line x1="0" y1="7" x2="32" y2="7" stroke={color(index)} strokeWidth="2" strokeDasharray={DASHES[index % 5]} />
    <Marker index={index} cx={16} cy={7} />
  </svg>
);

export type Series = { id: string; name: string; points: { date: string; value: number }[] };
export type Mode = "pct" | "eur";
const short = (t: number) => formatDate(new Date(t).toISOString().slice(0, 10)).slice(0, 5);

export function PriceChart({ series, mode, unit, label }: { series: Series[]; mode: Mode; unit?: string; label: string }) {
  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const data = dates.map((date) => ({
    t: Date.parse(date),
    ...Object.fromEntries(series.flatMap((s) => {
      const p = s.points.find((x) => x.date === date);
      return p ? [[s.id, p.value]] : [];
    })),
  }));
  const format = (v: number) => (mode === "pct" ? formatPct(v) : formatUnitPrice(v));
  const full = (date: string) => {
    const found = data.find((d) => d.t === Date.parse(date)) as Record<string, number> | undefined;
    return series.map((s) => (found?.[s.id] === undefined ? "—" : format(found[s.id])));
  };
  return (
    <div className={cn("min-w-0", seriesPalette)}>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
        {series.map((s, i) => <li key={s.id} className="flex items-center gap-1.5 text-sm font-semibold"><Swatch index={i} />{s.name}</li>)}
      </ul>
      <p className="mb-1 text-sm text-ink-2">{mode === "pct" ? "Variação desde a primeira compra" : `€ por ${unit ?? "unidade"}, sem IVA`}</p>
      <div className="h-64 w-full sm:h-80" role="img" aria-label={`${label}. Os valores estão na tabela por baixo.`}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 256 }}>
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <CartesianGrid stroke="var(--rule)" vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} padding={{ left: 8, right: 8 }} tickFormatter={short} minTickGap={24} stroke="var(--rule)" tick={{ fill: "var(--ink-2)", fontSize: 12 }} />
            <YAxis width={mode === "pct" ? 52 : 58} domain={["auto", "auto"]} stroke="var(--rule)" tick={{ fill: "var(--ink-2)", fontSize: 12 }}
              tickFormatter={(v: number) => (mode === "pct" ? `${Math.round(v * 10) / 10}%` : `${v.toLocaleString("pt-PT", { maximumFractionDigits: 2 })} €`)} />
            <Tooltip
              contentStyle={{ background: "var(--paper)", border: "1px solid var(--rule)", borderRadius: 8, color: "var(--ink)" }}
              itemStyle={{ color: "var(--ink)" }}
              labelFormatter={(t) => formatDate(new Date(Number(t)).toISOString().slice(0, 10))}
              formatter={(v, name) => [format(Number(v)), name]}
            />
            {series.map((s, i) => (
              <Line key={s.id} dataKey={s.id} name={s.name} stroke={color(i)} strokeWidth={2} strokeDasharray={DASHES[i % 5]} connectNulls isAnimationActive={false}
                dot={({ key, cx, cy }) => (cx == null || cy == null ? <g key={key} /> : <Marker key={key} index={i} cx={cx} cy={cy} />)} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2">
        <summary className="flex min-h-11 items-center font-semibold text-carbon">Ver em tabela</summary>
        <div className="max-w-full overflow-x-auto" tabIndex={0}>
          <table className="w-full text-sm">
            <caption className="sr-only">{label}</caption>
            <thead><tr className="border-b border-rule text-left">
              <th scope="col" className="py-2 pr-4">Data</th>
              {series.map((s) => <th key={s.id} scope="col" className="py-2 pr-4 text-right">{s.name}</th>)}
            </tr></thead>
            <tbody>
              {dates.map((d) => (
                <tr key={d} className="border-b border-rule">
                  <th scope="row" className="whitespace-nowrap py-2 pr-4 text-left font-normal">{formatDate(d)}</th>
                  {full(d).map((v, i) => <td key={series[i].id} className="whitespace-nowrap py-2 pr-4 text-right">{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

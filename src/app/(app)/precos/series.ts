import type { PricePoint } from "@/domain/negotiation";

/** Um ponto por dia (média ponderada pela quantidade). `lines` vem ordenado por data. */
export function dailyPoints(lines: PricePoint[]) {
  const days = new Map<string, { cents: number; qty: number }>();
  for (const l of lines) {
    const d = days.get(l.date) ?? { cents: 0, qty: 0 };
    days.set(l.date, { cents: d.cents + l.net_cents, qty: d.qty + l.base_qty });
  }
  return [...days].map(([date, d]) => ({ date, value: d.cents / 100 / d.qty }));
}

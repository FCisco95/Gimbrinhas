import { describe, expect, it } from "vitest";
import { negotiate, perDelivery, recentRises, type NegotiationInput, type PricePoint } from "@/domain/negotiation";

const today = "2026-12-22";
const buy = (date: string, price: number, over: Partial<PricePoint> = {}): PricePoint => ({
  item_id: "i1", item: "Tomate", base_unit: "kg", supplier_id: "a", supplier: "Horta", invoice_id: `${over.supplier_id ?? "a"}-${date}`,
  date, base_qty: 30, net_cents: Math.round(price * 3000), unit_price: price, ...over,
});
const input = (over: Partial<NegotiationInput> = {}): NegotiationInput => ({
  supplierId: "a", supplierName: "Horta", restaurant: "Taberna", today, minPct: 3,
  purchases: [], invoiceCount: 0, totalCents: 0, firstDate: null, terms: [], ...over,
});

describe("subidas recentes", () => {
  it("vai do preço anterior ao atual e estima o mês pelos últimos 90 dias", () => {
    const [r] = recentRises([buy("2026-11-01", 1), buy("2026-12-12", 1.1), buy("2026-12-20", 1.2)], { today, minPct: 3 });
    expect(r).toMatchObject({ before: 1, now: 1.2, extraMonthCents: 600 });
    expect(r.pct).toBeCloseTo(20);
  });
  it("não avisa se voltou a descer, se é pouco ou se é antiga", () => {
    const o = { today, minPct: 3 };
    expect(recentRises([buy("2026-11-01", 1), buy("2026-12-12", 1.2), buy("2026-12-20", 1)], o)).toEqual([]);
    expect(recentRises([buy("2026-11-01", 1), buy("2026-12-20", 1.02)], o)).toEqual([]);
    expect(recentRises([buy("2026-09-01", 1), buy("2026-10-01", 1.5)], o)).toEqual([]);
  });
  it("duas linhas da mesma fatura são um só preço", () => {
    const [d] = perDelivery([buy("2026-12-01", 1), buy("2026-12-01", 2)]);
    expect(d).toMatchObject({ base_qty: 60, unit_price: 1.5 });
  });
});

describe("negociar", () => {
  it("sem dados não diz nada", () => {
    expect(negotiate(input())).toEqual({ arguments: [], message: null });
    expect(negotiate(input({ purchases: [buy("2026-12-01", 1)], invoiceCount: 1, totalCents: 3000, firstDate: "2026-12-01" }))).toEqual({ arguments: [], message: null });
  });
  it("cada argumento sai dos números", () => {
    const n = negotiate(input({
      purchases: [buy("2026-10-01", 1), buy("2026-12-01", 1.2), buy("2026-12-10", 1.05, { supplier_id: "b", supplier: "Mercado" })],
      invoiceCount: 6, totalCents: 123_450, firstDate: "2026-10-01",
      terms: Array.from({ length: 5 }, () => ({ dueDate: "2026-11-01", lastPaidOn: "2026-10-30", outstandingCents: 0 })),
    }));
    expect(n.arguments.map((a) => a.kind)).toEqual(["volume", "rise", "cheaper", "punctual"]);
    expect(n.arguments[1].text).toContain("+20,0%");
    expect(n.arguments[2].text).toContain("Mercado");
    expect(n.message).not.toContain("Mercado");
    expect(n.message).toContain("Taberna");
  });
  it("não gaba pontualidade com faturas vencidas por pagar ou poucas faturas", () => {
    const paid = { dueDate: "2026-11-01", lastPaidOn: "2026-10-30", outstandingCents: 0 };
    expect(negotiate(input({ terms: [paid, paid, paid, paid] })).arguments).toEqual([]);
    expect(negotiate(input({ terms: [...Array(9).fill(paid), { dueDate: "2026-12-01", lastPaidOn: null, outstandingCents: 100 }] })).arguments).toEqual([]);
  });
  it("um preço antigo de outro fornecedor não serve", () => {
    const n = negotiate(input({ purchases: [buy("2026-01-05", 0.5, { supplier_id: "b" }), buy("2026-12-01", 1.2)] }));
    expect(n.arguments).toEqual([]);
  });
});

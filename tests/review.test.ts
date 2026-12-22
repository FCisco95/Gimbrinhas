import { describe, expect, it } from "vitest";
import {
  applyKnown, basePrice, checkSums, contentDisposition, dueLabel, emptyForm, emptyLine, filterHref, lastPrice, linkItem, listTotals, parseFilters, toInput,
  type InvoiceForm, type LineForm,
} from "@/components/invoice/logic";
import { invoiceInput } from "@/domain/invoice-input";

const SUP = "11111111-1111-4111-8111-111111111111";
const ITEM = "22222222-2222-4222-8222-222222222222";
const options = { suppliers: [{ id: SUP, name: "Horta", nif: "500000018" }], items: [{ id: ITEM, name: "Tomate", baseUnit: "kg" as const }] };
const line = (over: Partial<LineForm> = {}): LineForm => ({ ...emptyLine("a"), description: "TOMATE RAMA", quantity: "3", unit: "CX", net: "26,10", vatRate: "6", ...over });
const form = (over: Partial<InvoiceForm> = {}): InvoiceForm => ({ ...emptyForm("2026-12-01"), supplierId: SUP, number: "FT 1", net: "26,10", vat: "1,57", total: "27,67", lines: [line()], ...over });

describe("formulário", () => {
  it("lê vírgulas portuguesas e produz um input válido", () => {
    const r = toInput(form({ lines: [line({ item: ITEM, factor: "6" })] }), { ...options, confirming: true });
    expect(r.ok && invoiceInput.parse(r.input)).toMatchObject({ netCents: 2610, totalCents: 2767, lines: [{ quantity: 3, netCents: 2610, item: { kind: "existing", factor: 6 } }] });
  });
  it("guardar para depois aceita uma fatura incompleta; confirmar não", () => {
    const empty = emptyForm("");
    expect(toInput(empty, { ...options, confirming: false }).ok).toBe(true);
    const r = toInput(empty, { ...options, confirming: true });
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(["issueDate", "number", "supplier", "total"]);
  });
  it("reaproveita fornecedor e artigo já existentes em vez de duplicar", () => {
    const r = toInput(form({ supplierId: "new", supplierName: "horta", lines: [line({ item: "new", newName: "tomate", factor: "6" })] }), { ...options, confirming: true });
    expect(r.ok && r.input.supplier).toEqual({ kind: "existing", supplierId: SUP });
    expect(r.ok && r.input.lines[0].item).toEqual({ kind: "existing", itemId: ITEM, factor: 6 });
  });
  it("aponta o campo errado", () => {
    const r = toInput(form({ supplierId: "new", supplierName: "X", supplierNif: "123", lines: [line({ item: ITEM, factor: "", net: "abc" })] }), { ...options, confirming: false });
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(["line-0-factor", "line-0-net", "supplierNif"]);
  });
  it("liga a linha ao artigo já conhecido deste fornecedor", () => {
    const known = [{ supplierId: SUP, descriptionKey: "tomate rama", unitKey: "cx", itemId: ITEM, factor: 6 }];
    expect(applyKnown(line(), SUP, known)).toMatchObject({ item: ITEM, factor: "6" });
    expect(applyKnown(line(), "outro", known).item).toBe("");
  });
  it("a embalagem lida sugere a conversão só quando a medida bate certo", () => {
    const l = line({ packaging: { factor: 0.75, baseUnit: "l" } });
    expect(linkItem(l, "new", options.items)).toMatchObject({ baseUnit: "l", factor: "0,75", newName: "TOMATE RAMA" });
    expect(linkItem(l, ITEM, options.items)).toMatchObject({ baseUnit: "kg", factor: "" });
    expect(linkItem(line({ unit: "KG" }), ITEM, options.items).factor).toBe("1");
  });
  it("preço por unidade base e comparação com o anterior à data", () => {
    expect(basePrice(line({ factor: "6" }))).toBeCloseTo(1.45);
    expect(basePrice(line({ factor: "" }))).toBeNull();
    const history = [{ supplierId: SUP, itemId: ITEM, date: "2026-11-01", price: 1.4 }, { supplierId: SUP, itemId: ITEM, date: "2026-12-10", price: 2 }];
    expect(lastPrice(history, SUP, ITEM, "2026-12-01")?.price).toBe(1.4);
  });
  it("contas ao vivo", () => {
    expect(checkSums(form())).toMatchObject({ totalOk: true, linesOk: true });
    expect(checkSums(form({ total: "30" }))).toMatchObject({ totalOk: false, totalDiff: 233 });
    expect(checkSums(form({ lines: [line({ net: "20" })] }))).toMatchObject({ linesOk: false, linesDiff: -610 });
  });
});

describe("lista", () => {
  it("prazos legíveis", () => {
    const at = (d: string) => dueLabel(d, "2026-12-10");
    expect([at("2026-12-13"), at("2026-12-05"), at("2026-12-10"), at("2026-12-11"), at("2026-12-09")])
      .toEqual(["vence em 3 dias", "venceu há 5 dias", "vence hoje", "vence amanhã", "venceu ontem"]);
  });
  it("notas de crédito subtraem e as por rever não somam na lista mista", () => {
    const r = (status: string, doc_type: string, total_cents: number) => ({ status, doc_type, total_cents, outstanding_cents: 0 });
    expect(listTotals([r("confirmed", "FT", 1000), r("confirmed", "NC", 200), r("review", "FT", 500)])).toMatchObject({ total: 800, skippedReview: 1 });
    expect(listTotals([r("review", "FT", 500)])).toMatchObject({ total: 500, skippedReview: 0 });
  });
  it("filtros do URL ignoram lixo e mantêm-se ao mudar de separador", () => {
    const f = parseFilters({ estado: "x", fornecedor: "1 or 1=1", periodo: "mes-passado", q: "horta" }, "2027-01-15");
    expect(f).toMatchObject({ supplierId: "", from: "2026-12-01", to: "2026-12-31", search: "horta" });
    expect(f.tab.key).toBe("todas");
    expect(filterHref(f, "vencidas")).toBe("/faturas?estado=vencidas&periodo=mes-passado&q=horta");
  });
});

it("nome do ficheiro no cabeçalho não permite injeção", () => {
  const h = contentDisposition('fatura "çã"\r\nX: 1.pdf');
  expect(h).not.toMatch(/[\r\n]/);
  expect(h).toBe(`inline; filename="fatura ____X: 1.pdf"; filename*=UTF-8''fatura%20%22%C3%A7%C3%A3%22X%3A%201.pdf`);
});

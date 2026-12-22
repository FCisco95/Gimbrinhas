import { describe, expect, it } from "vitest";
import { addMonths, isIsoDate } from "@/domain/dates";
import { duplicateReason, type DuplicateProbe } from "@/domain/duplicates";
import { parseDecimal, parseEuroToCents, toCents } from "@/domain/money";
import { isValidNif } from "@/domain/nif";
import { normalizeDocNumber } from "@/domain/text";

describe("dinheiro", () => {
  it.each([["1.234,56", 123456], ["1234.56", 123456], ["12,5 €", 1250], ["1.234", 123400], ["0,01", 1], ["-3,20", -320]])("lê %s", (s, c) => expect(parseEuroToCents(s)).toBe(c));
  it.each(["", "abc", "1,2,3", "1,234.56", "12€34x"])("recusa %s", (s) => expect(parseDecimal(s)).toBeNull());
  it("arredonda sem erro binário", () => { expect(toCents(1.005)).toBe(101); expect(toCents(-1.005)).toBe(-101); expect(toCents(8.7 * 3)).toBe(2610); });
});
describe("datas", () => {
  it("meses curtos não perdem o dia pedido", () => {
    expect(addMonths("2026-01-31", 1, 31)).toBe("2026-02-28");
    expect(addMonths("2026-02-28", 1, 31)).toBe("2026-03-31");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
  });
  it("valida datas reais", () => { expect(isIsoDate("2026-02-29")).toBe(false); expect(isIsoDate("2028-02-29")).toBe(true); });
});
it("NIF: dígito de controlo", () => {
  expect(isValidNif("500000018")).toBe(true);
  expect(isValidNif("500000019")).toBe(false);
  expect(isValidNif("999999990")).toBe(true);
  expect(isValidNif("400000000")).toBe(false);
});
it("número de documento ignora separadores", () => expect(normalizeDocNumber("FT 2026/123")).toBe(normalizeDocNumber("ft2026-123")));
describe("duplicados", () => {
  const p = (o: Partial<DuplicateProbe>): DuplicateProbe => ({ id: "1", supplierId: "s", docType: "FT", numberKey: "A1", atcud: null, totalCents: 1000, issueDate: "2026-12-10", sha256: null, recurringId: null, ...o });
  it("mesmo número", () => expect(duplicateReason(p({}), p({ id: "2" }))).toBe("number"));
  it("mesmo ficheiro, mesmo sem fornecedor", () => expect(duplicateReason(p({ sha256: "x", supplierId: null }), p({ id: "2", sha256: "x" }))).toBe("file"));
  it("o número ganha ao ficheiro: o mesmo documento nunca passa por suspeita", () => {
    expect(duplicateReason(p({ sha256: "x" }), p({ id: "2", sha256: "x" }))).toBe("number");
    expect(duplicateReason(p({ sha256: "x", atcud: "Z-1", numberKey: "B" }), p({ id: "2", sha256: "x", atcud: "Z-1" }))).toBe("number");
  });
  it("mesmo valor a 3 dias é suspeita, a 4 não", () => {
    expect(duplicateReason(p({}), p({ id: "2", numberKey: "B", issueDate: "2026-12-13" }))).toBe("amount");
    expect(duplicateReason(p({}), p({ id: "2", numberKey: "B", issueDate: "2026-12-14" }))).toBeNull();
  });
  it("fornecedores diferentes não se confundem", () => expect(duplicateReason(p({ atcud: "Z-1" }), p({ id: "2", supplierId: "t", atcud: "Z-1" }))).toBeNull());
});

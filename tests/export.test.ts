import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { documents, invoices } from "@/db/schema";
import { exportPath, safeSegment, summaryCsv, textCell } from "@/domain/csv";
import { buildExport, exportSummary } from "@/server/export";
import { confirmInvoice, createDraft } from "@/server/invoices";
import { input, setup } from "./helpers";
import { eq } from "drizzle-orm";

describe("csv", () => {
  it("usa ; , BOM, datas portuguesas e NC negativa", () => {
    const csv = summaryCsv([{ issueDate: "2026-12-03", supplier: "Horta; \"Vale\"", nif: "500000018", docType: "NC", number: "NC 1", category: null, netCents: 100000, vatCents: 6, totalCents: 100006, paidCents: 0, file: null }]);
    expect(csv.startsWith("\uFEFFData;Fornecedor;NIF;")).toBe(true);
    expect(csv).toContain('03/12/2026;"Horta; ""Vale""";500000018;NC;NC 1;;-1000,00;-0,06;-1000,06;0,00;');
  });
  it("texto nunca vira fórmula", () => {
    for (const bad of ["=1+1", "+351", "-2", "@SUM(A1)", "\tx", "  =cmd"]) expect(textCell(bad).replace(/^"/, "").startsWith("'")).toBe(true);
    expect(textCell("Horta = boa")).toBe("Horta = boa");
  });
});

describe("nomes de ficheiro", () => {
  it("não saem da pasta", () => {
    for (const bad of ["../../etc/passwd", "..\\..\\x", "/abs", "a\0b", "...", "CON"]) {
      const s = safeSegment(bad, "x");
      expect(s).not.toMatch(/[/\\\0]|\.\.|^\./);
      expect(s.toLowerCase()).not.toBe("con");
    }
    expect(safeSegment("   ", "x")).toBe("x");
  });
  it("repetidos não se apagam uns aos outros", () => {
    const taken = new Set<string>();
    const d = { issueDate: "2026-12-03", supplier: "Fornecedor", number: "FT 1/23", category: "Alimentação", mime: "application/pdf" };
    expect(exportPath(taken, d)).toBe("Alimentação/2026-12-03_Fornecedor_FT-1-23.pdf");
    expect(exportPath(taken, { ...d, supplier: "FORNECEDOR" })).toBe("Alimentação/2026-12-03_FORNECEDOR_FT-1-23_2.pdf");
  });
});

it("o ZIP leva só confirmadas do período, com o ficheiro e o resumo", async () => {
  const s = await setup();
  await s.inA(async (tx) => {
    const [doc] = await tx.insert(documents).values({ orgId: s.a, filename: "x.pdf", mime: "application/pdf", sizeBytes: 3, sha256: "abc", bytes: new Uint8Array([1, 2, 3]), source: "upload" }).returning();
    const id = await createDraft(tx, s.a, input(), { source: "upload", documentId: doc.id });
    await confirmInvoice(tx, s.a, id);
    await createDraft(tx, s.a, input({ number: "FT 9/9" }), { source: "manual" });
    expect((await tx.select().from(invoices).where(eq(invoices.status, "review")))).toHaveLength(1);
  });
  expect(await s.inA((tx) => exportSummary(tx, "2026-12-01", "2026-12-31"))).toEqual({ count: 1, noFile: 0, recurringNoFile: 0 });
  const zip = await JSZip.loadAsync(await s.inA((tx) => buildExport(tx, "2026-12-01", "2026-12-31")));
  const files = Object.values(zip.files).filter((f) => !f.dir).map((f) => f.name).sort();
  expect(files).toEqual(["Sem-categoria/2026-12-01_Horta_FT-1-1.pdf", "resumo.csv"]);
  expect([...await zip.file(files[0])!.async("uint8array")]).toEqual([1, 2, 3]);
  expect(await zip.file("resumo.csv")!.async("string")).toContain("Sem-categoria/2026-12-01_Horta_FT-1-1.pdf");
});

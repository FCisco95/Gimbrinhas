import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { loadSample, SAMPLE_IDS } from "@/app/(app)/capturar/samples";
import { openPglite, withOrg, type Db } from "@/db/client";
import { documents, invoiceLines, invoices, items, organizations, suppliers } from "@/db/schema";
import { ensureDemoOrg } from "@/server/demo";
import { extractWithAi, sanitize, type Extracted } from "@/server/extraction/ai";
import { findAtQr } from "@/server/extraction/decode-qr";
import { detectMime, ingestDocument } from "@/server/intake";

const ORG = "11111111-1111-4111-8111-111111111111";
let db: Db;
beforeAll(async () => {
  db = await openPglite();
  await ensureDemoOrg(db, ORG);
});

const read = (file: string) => readFile(`samples/${file}`).then((b) => new Uint8Array(b));
const get = (id: string) => withOrg(db, ORG, async (tx) => {
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, id));
  const lines = await tx.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, id)).orderBy(invoiceLines.position);
  const [supplier] = inv.supplierId ? await tx.select().from(suppliers).where(eq(suppliers.id, inv.supplierId)) : [];
  return { inv, lines, supplier };
});

/** PDF mínimo de uma página com um JPEG lá dentro. */
async function pdfWith(image: Uint8Array) {
  const { data, info } = await sharp(image).jpeg({ quality: 92 }).toBuffer({ resolveWithObject: true });
  const [w, h] = [595, Math.round((595 * info.height) / info.width)];
  const content = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
  const objects: (string | Buffer)[][] = [
    ["<</Type/Catalog/Pages 2 0 R>>"], ["<</Type/Pages/Kids[3 0 R]/Count 1>>"],
    [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>`],
    [`<</Type/XObject/Subtype/Image/Width ${info.width}/Height ${info.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${data.length}>>stream\n`, data, "\nendstream"],
    [`<</Length ${content.length}>>stream\n${content}\nendstream`],
  ];
  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n")];
  objects.forEach((o, i) => parts.push(Buffer.from(`${i + 1} 0 obj\n`), ...o.map((p) => Buffer.from(p)), Buffer.from("\nendobj\n")));
  parts.push(Buffer.from("trailer\n<</Root 1 0 R>>\n%%EOF\n"));
  return new Uint8Array(Buffer.concat(parts));
}

describe("leitura do QR nos exemplos", () => {
  it.each([["azeite.png", "500000050", "FT"], ["horta.jpg", "500000018", "FT"], ["credito.png", "500000034", "NC"]])("%s", async (file, nif, type) => {
    const { qr } = await findAtQr(await read(file), file.endsWith("png") ? "image/png" : "image/jpeg");
    expect(qr).toMatchObject({ supplierNif: nif, appDocType: type });
  });
  it("lê uma fotografia deitada", async () => {
    const turned = new Uint8Array(await sharp(await read("horta.jpg")).rotate(90).jpeg().toBuffer());
    expect((await findAtQr(turned, "image/jpeg")).qr?.number).toBe("FT EX2026/70233");
  });
  it("lê o QR dentro de um PDF", async () => {
    expect((await findAtQr(await pdfWith(await read("azeite.png")), "application/pdf")).qr?.number).toBe("FT EX2026/90417");
  });
  it("não rebenta com um PDF estragado nem com uma imagem sem QR", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await findAtQr(new TextEncoder().encode("%PDF-1.4 lixo"), "application/pdf")).qr).toBeNull();
    const blank = new Uint8Array(await sharp({ create: { width: 200, height: 200, channels: 3, background: "#fff" } }).png().toBuffer());
    expect((await findAtQr(blank, "image/png")).qr).toBeNull();
    vi.restoreAllMocks();
  });
});

describe("entrada de documentos", () => {
  it.each(SAMPLE_IDS)("exemplo %s: cria fatura por rever que bate certo", async (id) => {
    const s = await loadSample(id, "2026-12-22");
    const { invoiceId } = await ingestDocument({ db, orgId: ORG }, s.file, s.opts);
    const { inv, lines, supplier } = await get(invoiceId);
    expect(inv).toMatchObject({ status: "review", source: "sample", issueDate: "2026-12-21" });
    expect(inv.extraction).toMatchObject({ header: "qr", lines: "sample" });
    expect(inv.extraction!.warnings).toEqual(["Exemplo inventado: a data foi ajustada para esta semana."]);
    expect(supplier.name).toContain("(exemplo)");
    expect(lines.reduce((a, l) => a + l.netCents, 0)).toBe(inv.netCents);
    const unknown = lines.filter((l) => !l.itemId).map((l) => l.description);
    expect(unknown).toEqual(id === "horta" ? ["COENTROS MOLHO"] : []);
    const again = await ingestDocument({ db, orgId: ORG }, s.file, s.opts);
    expect(again).toEqual({ invoiceId, existing: true });
  });

  it("o azeite do exemplo está mais caro por litro", async () => {
    await withOrg(db, ORG, async (tx) => {
      const [item] = await tx.select().from(items).where(eq(items.name, "Azeite virgem extra"));
      const all = await tx.select().from(invoiceLines).where(eq(invoiceLines.itemId, item.id));
      const prices = all.map((l) => l.netCents / l.quantity / l.factor!);
      expect(Math.max(...prices)).toBe(740);
    });
  });

  const ai: Extracted = {
    supplierName: "Outro nome", supplierNif: "500000018", buyerNif: null, number: "FT EX2026/70233", date: "2026-12-18", dueDate: null, docType: "FT",
    netCents: 100, vatCents: 6, totalCents: 106, droppedLines: 0,
    lines: [{ description: "Limão", quantity: 1, unit: "kg", netCents: 100, vatRate: 6, packaging: null }],
  };

  it("com QR e IA ganha o QR, com avisos das diferenças", async () => {
    await db.update(organizations).set({ nif: "501442600" }).where(eq(organizations.id, ORG));
    const { invoiceId } = await ingestDocument({ db, orgId: ORG }, { bytes: await read("horta.jpg"), filename: "foto.jpg", source: "photo" }, { readWithAi: async () => ai });
    const { inv, lines, supplier } = await get(invoiceId);
    expect(inv).toMatchObject({ totalCents: expect.any(Number), number: "FT EX2026/70233", source: "photo" });
    expect(inv.totalCents).not.toBe(106);
    expect(lines[0].itemId).not.toBeNull();
    expect(supplier.nif).toBe("500000018");
    const warnings = inv.extraction!.warnings.join("\n");
    expect(warnings).toContain("Total: o QR diz");
    expect(warnings).toContain("As linhas somam");
    expect(warnings).toContain("consumidor final");
    await db.update(organizations).set({ nif: null }).where(eq(organizations.id, ORG));
  });

  it("cria fatura mesmo sem ler nada, e guarda o ficheiro tal como veio", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const bytes = new TextEncoder().encode("%PDF-1.4 lixo");
    const { invoiceId } = await ingestDocument({ db, orgId: ORG }, { bytes, filename: "../x.pdf", source: "upload" }, {
      readWithAi: async () => { throw new Error("sem rede"); },
    });
    const { inv, lines } = await get(invoiceId);
    expect(inv).toMatchObject({ status: "review", supplierId: null, totalCents: 0, extraction: { header: "none", lines: "none" } });
    expect(lines).toEqual([]);
    const [doc] = await withOrg(db, ORG, (tx) => tx.select().from(documents).where(eq(documents.id, inv.documentId!)));
    expect([...doc.bytes]).toEqual([...bytes]);
    vi.restoreAllMocks();
  });

  it("recusa HEIC, tipos estranhos e ficheiros grandes", async () => {
    expect(() => detectMime(new TextEncoder().encode("\0\0\0\u0018ftypheic"))).toThrow("HEIC");
    expect(() => detectMime(new TextEncoder().encode("GIF89a"))).toThrow("PDF, JPEG, PNG ou WebP");
    await expect(ingestDocument({ db, orgId: ORG }, { bytes: new Uint8Array(4_000_001), filename: "g.pdf", source: "upload" })).rejects.toThrow("4 MB");
  });
});

describe("leitura com o Claude", () => {
  const raw = {
    supplierName: " Talho\n ", supplierNif: "PT 500 000 026", buyerNif: "123", number: "FT 1", date: "31/12/2026", dueDate: null, docType: "nc",
    netTotal: -10, vatTotal: -0.6, total: -10.6,
    lines: [
      { description: "POLVO", quantity: -1, unit: null, netTotal: -10, vatRate: 600, packaging: { baseUnitsPerUnit: -1, baseUnit: "kg" as const } },
      { description: "  ", quantity: 1, unit: "un", netTotal: 1, vatRate: 6, packaging: null },
    ],
  };
  it("valida e limita a resposta", () => {
    expect(sanitize(raw)).toMatchObject({
      supplierName: "Talho", supplierNif: "500000026", buyerNif: null, date: null, docType: "NC", netCents: 1000, totalCents: 1060, droppedLines: 1,
      lines: [{ description: "POLVO", quantity: 1, unit: "un", netCents: 1000, vatRate: null, packaging: null }],
    });
  });
  it("sem chave devolve null; envia o ficheiro antes do texto e só aceita end_turn", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await extractWithAi(new Uint8Array(), "application/pdf")).toBeNull();
    const parse = vi.fn().mockResolvedValueOnce({ stop_reason: "end_turn", parsed_output: raw }).mockResolvedValueOnce({ stop_reason: "max_tokens", parsed_output: raw });
    const client = { messages: { parse } } as unknown as Anthropic;
    expect((await extractWithAi(new Uint8Array([1]), "application/pdf", client))!.lines).toHaveLength(1);
    expect(parse.mock.calls[0][0].messages[0].content.map((c: { type: string }) => c.type)).toEqual(["document", "text"]);
    await expect(extractWithAi(await read("credito.png"), "image/png", client)).rejects.toThrow("max_tokens");
    expect(parse.mock.calls[1][0].messages[0].content[0].type).toBe("image");
    vi.unstubAllEnvs();
  });
});

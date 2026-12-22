import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type Sharp } from "sharp";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { parseAtQr, type AtQr } from "./qr";

/*
 * Procura o QR da AT numa imagem ou num PDF. PDF: cada página é desenhada com o pdf.js e
 * tratada como uma fotografia. (Não usar mupdf: é AGPL e fechava a porta a mudar de licença.)
 */

export type QrSearch = { qr: AtQr | null; warnings: string[] };

const MAX_PDF_PAGES = 6;
/** Um PDF de 1 MB pode trazer uma imagem de vários GB depois de aberta. 40 MP chega para um A4 a 600 dpi. */
export const MAX_PIXELS = 40_000_000;
/** Descodificadores de JPEG 2000 e JBIG2, comuns em digitalizadores. */
const PDF_WASM = path.join(process.cwd(), "node_modules/pdfjs-dist/wasm/");

let zxing: Promise<unknown> | undefined;
/** O .wasm vem de node_modules: sem isto a biblioteca ia buscá-lo a uma CDN. */
function loadZxing() {
  zxing ??= readFile(path.join(process.cwd(), "node_modules/zxing-wasm/dist/reader/zxing_reader.wasm"))
    .then((b) => prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(b).buffer }, fireImmediately: true }))
    .catch((e) => {
      zxing = undefined;
      throw e;
    });
  return zxing;
}

type Variant = (img: Sharp) => Sharp;
// Da mais barata para a mais insistente; pára na primeira que der um QR da AT.
const VARIANTS: Variant[] = [
  (i) => i.resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }),
  (i) => i.resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true }).greyscale().normalise(),
  (i) => i.resize({ width: 3200, height: 3200, fit: "inside" }).greyscale().normalise().sharpen(),
  (i) => i.resize({ width: 2000, height: 2000, fit: "inside" }).greyscale().normalise().median(3).threshold(128),
];

async function searchImage(bytes: Uint8Array): Promise<AtQr[]> {
  await loadZxing();
  for (const variant of VARIANTS) {
    const base = sharp(bytes, { limitInputPixels: MAX_PIXELS }).rotate().flatten({ background: "#ffffff" });
    const { data, info } = await variant(base).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const results = await readBarcodes(
      { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), width: info.width, height: info.height, colorSpace: "srgb" } as ImageData,
      { formats: ["QRCode"], tryHarder: true, maxNumberOfSymbols: 8 },
    );
    const found = results.flatMap((r) => parseAtQr(r.text) ?? []);
    if (found.length) return found;
  }
  return [];
}

async function searchPdf(bytes: Uint8Array): Promise<QrSearch> {
  const [{ getDocument }, { createCanvas }] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("@napi-rs/canvas")]);
  // Cópia: o pdf.js fica com o buffer. Sem fontes do sistema, para dar o mesmo em todas as máquinas.
  const task = getDocument({ data: bytes.slice(), maxImageSize: MAX_PIXELS, wasmUrl: PDF_WASM, useSystemFonts: false, verbosity: 0 });
  try {
    const doc = await task.promise;
    const count = doc.numPages;
    // Primeiras páginas e a última: o QR costuma estar na primeira ou junto aos totais.
    const pages = [...new Set([...Array(Math.min(count, MAX_PDF_PAGES)).keys(), count - 1])].map((p) => p + 1);
    const found = new Map<string, AtQr>();
    for (const n of pages) {
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 2600 / Math.max(size.width, size.height, 1)) });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport, background: "#ffffff" }).promise;
      for (const qr of await searchImage(canvas.toBuffer("image/png"))) found.set(qr.raw, qr);
      page.cleanup();
    }
    const [first] = found.values();
    const warnings = found.size > 1 ? ["O ficheiro tem mais do que uma fatura; só li a primeira. Junta as outras em separado."] : [];
    return { qr: first ?? null, warnings };
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException") return { qr: null, warnings: ["O PDF tem palavra-passe. Envia-o sem proteção."] };
    throw e;
  } finally {
    await task.destroy();
  }
}

/** Nunca falha: um ficheiro estragado ou sem QR devolve `qr: null`. */
export async function findAtQr(bytes: Uint8Array, mime: string): Promise<QrSearch> {
  try {
    if (mime === "application/pdf") return await searchPdf(bytes);
    const [qr] = await searchImage(bytes);
    return { qr: qr ?? null, warnings: [] };
  } catch (e) {
    console.error("leitura do QR falhou:", e instanceof Error ? e.name : "erro");
    return { qr: null, warnings: ["Não consegui abrir o ficheiro para ler o QR. Confirma que não está estragado."] };
  }
}

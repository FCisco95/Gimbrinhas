import { parseAtQr, type AtQr } from "@/server/extraction/qr";

/*
 * Lê o QR da AT no próprio browser: a fatura nunca sai do telemóvel. Serve só para o teste guiado.
 * A leitura do servidor (src/server/extraction/decode-qr.ts) insiste mais, com tratamento de imagem.
 */

const SIDES = [2400, 1400, 3200];
const MAX_PDF_PAGES = 6;

let zxing: Promise<typeof import("zxing-wasm/reader")> | undefined;
function loadZxing() {
  zxing ??= import("zxing-wasm/reader").then((m) => {
    // Sem isto a biblioteca ia buscar o .wasm a uma CDN.
    const url = new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href;
    m.prepareZXingModule({ overrides: { locateFile: (p: string, prefix: string) => (p.endsWith(".wasm") ? url : prefix + p) } });
    return m;
  }).catch((e) => {
    zxing = undefined;
    throw e;
  });
  return zxing;
}

async function search(source: CanvasImageSource, width: number, height: number): Promise<AtQr | null> {
  const { readBarcodes } = await loadZxing();
  const canvas = document.createElement("canvas");
  const tried = new Set<number>();
  for (const side of SIDES) {
    const scale = Math.min(1, side / Math.max(width, height));
    if (tried.has(scale)) continue;
    tried.add(scale);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("sem canvas");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const found = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), { formats: ["QRCode"], tryHarder: true, maxNumberOfSymbols: 8 });
    for (const r of found) {
      const qr = parseAtQr(r.text);
      if (qr) return qr;
    }
  }
  return null;
}

async function searchPdf(file: File): Promise<AtQr | null> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).href;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), maxImageSize: 40_000_000, verbosity: 0 });
  try {
    const doc = await task.promise;
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PDF_PAGES); n++) {
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 2400 / Math.max(size.width, size.height, 1)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport, background: "#ffffff" }).promise;
      const qr = await search(canvas, canvas.width, canvas.height);
      if (qr) return qr;
    }
    return null;
  } finally {
    await task.destroy();
  }
}

/** null quando não há QR da AT legível. Lança erro se o ficheiro não abrir. */
export async function readQrHere(file: File): Promise<AtQr | null> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return searchPdf(file);
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return await search(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

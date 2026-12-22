/*
 * Gera as faturas de exemplo em samples/: imagem com um QR da AT que se lê a sério, mais um JSON
 * com as linhas. Tudo inventado; fornecedores, NIFs e descrições iguais aos de src/server/demo.ts.
 *   pnpm tsx scripts/make-samples.ts
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { prepareZXingModule, writeBarcode } from "zxing-wasm/writer";

const DATE = "2026-12-18";
const BUYER = "999999990"; // o restaurante de demonstração não tem NIF

type Line = { description: string; quantity: number; unit: string; price: number; vatRate: 6 | 13 | 23; factor: number; baseUnit: "kg" | "l" | "un" };
type Sample = { id: string; title: string; hint: string; supplier: string; nif: string; docType: "FT" | "NC"; number: string; atcud: string; lines: Line[]; tilt?: number; format: "png" | "jpg" };

const l = (description: string, quantity: number, unit: string, price: number, factor: number, baseUnit: Line["baseUnit"], vatRate: Line["vatRate"] = 6): Line =>
  ({ description, quantity, unit, price, vatRate, factor, baseUnit });

const SAMPLES: Sample[] = [
  {
    id: "azeite", title: "Mercearia: o azeite subiu", hint: "Fatura com um artigo bem mais caro do que na última entrega.",
    supplier: "Armazéns Trindade (exemplo)", nif: "500000050", docType: "FT", number: "FT EX2026/90417", atcud: "EXMPL050-90417", format: "png",
    lines: [l("AZEITE VE GARRAFAO 5L", 4, "GF", 37, 5, "l"), l("ARROZ CAROLINO 5KG", 5, "SC", 6.1, 5, "kg")],
  },
  {
    id: "horta", title: "Frutas e legumes: artigo novo", hint: "Traz uma linha que a app nunca viu.",
    supplier: "Horta do Vale (exemplo)", nif: "500000018", docType: "FT", number: "FT EX2026/70233", atcud: "EXMPL018-70233", format: "jpg", tilt: 1.6,
    lines: [l("TOMATE RAMA CAT I", 3, "CX", 10.32, 6, "kg"), l("LIMAO", 5, "KG", 1.7, 1, "kg"), l("COENTROS MOLHO", 20, "UN", 0.55, 1, "un")],
  },
  {
    id: "credito", title: "Peixaria: nota de crédito", hint: "Devolução de polvo, a abater a uma fatura.",
    supplier: "Peixe do Dia (exemplo)", nif: "500000034", docType: "NC", number: "NC EX2026/30058", atcud: "EXMPL034-30058", format: "png",
    lines: [l("POLVO T3 CONG", 2, "KG", 14.9, 1, "kg")],
  },
];

const eur = (cents: number) => (cents / 100).toFixed(2);
const pt = (cents: number) => eur(cents).replace(".", ",");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function totals(s: Sample) {
  const lines = s.lines.map((x) => ({ ...x, netCents: Math.round(x.quantity * x.price * 100) }));
  const net = lines.reduce((a, x) => a + x.netCents, 0);
  const rates = [...new Set(lines.map((x) => x.vatRate))].map((rate) => {
    const base = lines.filter((x) => x.vatRate === rate).reduce((a, x) => a + x.netCents, 0);
    return { rate, base, vat: Math.round((base * rate) / 100) };
  });
  const vat = rates.reduce((a, r) => a + r.vat, 0);
  return { lines, net, vat, total: net + vat, rates };
}

function qrText(s: Sample) {
  const t = totals(s);
  const codes = { 6: ["I3", "I4"], 13: ["I5", "I6"], 23: ["I7", "I8"] } as const;
  const bases = t.rates.sort((a, b) => a.rate - b.rate).map((r) => `${codes[r.rate][0]}:${eur(r.base)}*${codes[r.rate][1]}:${eur(r.vat)}`).join("*");
  return `A:${s.nif}*B:${BUYER}*C:PT*D:${s.docType}*E:N*F:${DATE.replace(/-/g, "")}*G:${s.number}*H:${s.atcud}*I1:PT*${bases}*N:${eur(t.vat)}*O:${eur(t.total)}*Q:EXMP*R:9999`;
}

async function render(s: Sample) {
  const t = totals(s);
  const qr = await writeBarcode(qrText(s), { format: "QRCode", scale: 6, addQuietZones: true, options: "eclevel=M" });
  if (!qr.image) throw new Error(qr.error);
  const qrPng = await sharp(Buffer.from(await qr.image.arrayBuffer())).resize(380, 380, { kernel: "nearest" }).png().toBuffer();

  const text = (x: number, y: number, value: string, size = 26, extra = "") => `<text x="${x}" y="${y}" font-size="${size}" ${extra}>${esc(value)}</text>`;
  const right = 'text-anchor="end"';
  const bold = 'font-weight="700"';
  const rows = t.lines.map((x, i) => {
    const y = 560 + i * 62;
    return text(80, y, x.description) + text(690, y, String(x.quantity), 26, right) + text(720, y, x.unit) +
      text(910, y, pt(Math.round(x.price * 100)), 26, right) + text(1000, y, `${x.vatRate}%`, 26, right) + text(1160, y, pt(x.netCents), 26, right);
  }).join("");
  const end = 560 + t.lines.length * 62;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1600" font-family="Helvetica, Arial, sans-serif" fill="#1b1b1b">
    <rect width="100%" height="100%" fill="#fdfdfb"/>
    ${text(80, 120, s.supplier, 44, bold)}
    ${text(80, 168, `NIF ${s.nif}  ·  Rua Inventada 1, Lisboa`)}
    ${text(80, 270, s.docType === "NC" ? "Nota de crédito" : "Fatura", 36, bold)}
    ${text(80, 318, s.number)}
    ${text(80, 356, `Data: ${DATE.split("-").reverse().join("/")}`)}
    ${text(80, 394, `ATCUD: ${s.atcud}`)}
    ${text(1160, 318, "Cliente: Taberna do Largo", 26, right)}
    ${text(1160, 356, "Consumidor final", 26, right)}
    <path d="M80 450H1160M80 505H1160M80 ${end - 20}H1160" stroke="#888" stroke-width="2"/>
    ${text(80, 488, "Descrição", 24, bold)}${text(690, 488, "Qtd.", 24, `${bold} ${right}`)}${text(720, 488, "Un.", 24, bold)}
    ${text(910, 488, "Preço", 24, `${bold} ${right}`)}${text(1000, 488, "IVA", 24, `${bold} ${right}`)}${text(1160, 488, "Valor", 24, `${bold} ${right}`)}
    ${rows}
    ${text(860, end + 40, "Sem IVA")}${text(1160, end + 40, `${pt(t.net)} €`, 26, right)}
    ${text(860, end + 82, "IVA")}${text(1160, end + 82, `${pt(t.vat)} €`, 26, right)}
    ${text(860, end + 136, "Total", 34, bold)}${text(1160, end + 136, `${pt(t.total)} €`, 34, `${bold} ${right}`)}
    ${text(540, 1540, "Documento inventado para demonstração. Sem valor fiscal.", 22, 'fill="#666"')}
  </svg>`;

  let img = sharp(Buffer.from(svg)).composite([{ input: qrPng, left: 80, top: 1110 }]);
  // Uma das faturas ligeiramente torta, como numa fotografia.
  if (s.tilt) img = sharp(await img.png().toBuffer()).rotate(s.tilt, { background: "#9a9488" });
  const out = s.format === "png" ? await img.png({ palette: true }).toBuffer() : await img.flatten({ background: "#fdfdfb" }).jpeg({ quality: 86 }).toBuffer();
  const dir = path.join(process.cwd(), "samples");
  await writeFile(path.join(dir, `${s.id}.${s.format}`), out);
  await writeFile(path.join(dir, `${s.id}.json`), `${JSON.stringify({
    title: s.title, hint: s.hint, file: `${s.id}.${s.format}`, supplierName: s.supplier,
    lines: t.lines.map((x) => ({ description: x.description, quantity: x.quantity, unit: x.unit, netCents: x.netCents, vatRate: x.vatRate, packaging: { factor: x.factor, baseUnit: x.baseUnit } })),
  }, null, 2)}\n`);
  console.log(`${s.id}.${s.format}: ${Math.round(out.length / 1024)} KB`);
}

async function main() {
  const wasm = await readFile(path.join(process.cwd(), "node_modules/zxing-wasm/dist/writer/zxing_writer.wasm"));
  prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasm).buffer } });
  for (const s of SAMPLES) await render(s);
}
void main();

import { formatDate } from "./dates";

/* CSV e nomes de ficheiro para o contabilista. Funções puras. */

/** Texto vindo de fora: nunca pode ser lido como fórmula pelo Excel, nem partir as colunas. */
export function textCell(value: string | null): string {
  let s = value ?? "";
  if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
/** Cêntimos → "-1234,56" (sem separador de milhares, para o Excel ler como número). */
export const moneyCell = (cents: number) => `${cents < 0 ? "-" : ""}${Math.floor(Math.abs(cents) / 100)},${String(Math.abs(cents) % 100).padStart(2, "0")}`;

export type ExportRow = {
  issueDate: string; supplier: string | null; nif: string | null; docType: string; number: string | null; category: string | null;
  netCents: number; vatCents: number; totalCents: number; paidCents: number; file: string | null;
};
const HEADER = ["Data", "Fornecedor", "NIF", "Tipo", "Número", "Categoria", "Valor sem IVA", "IVA", "Total", "Pago", "Ficheiro"];

export function summaryCsv(rows: ExportRow[]): string {
  const lines = rows.map((r) => {
    const sign = r.docType === "NC" ? -1 : 1;
    return [
      formatDate(r.issueDate), textCell(r.supplier), textCell(r.nif), textCell(r.docType), textCell(r.number), textCell(r.category),
      ...[r.netCents, r.vatCents, r.totalCents].map((c) => moneyCell(sign * c)), moneyCell(r.paidCents), textCell(r.file),
    ].join(";");
  });
  return `\uFEFF${[HEADER.join(";"), ...lines].join("\r\n")}\r\n`;
}

/** Um bocado de nome de ficheiro: só letras, números, ponto e hífen; sem "..", barras nem nomes reservados. */
export function safeSegment(value: string | null | undefined, fallback: string, max = 60): string {
  const s = (value ?? "").normalize("NFC")
    .replace(/[^\p{L}\p{N}.]+/gu, "-").replace(/\.{2,}/g, ".")
    .slice(0, max).replace(/^[-.]+|[-.]+$/g, "");
  if (!s) return fallback;
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? `_${s}` : s;
}

const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" };
export const fileExtension = (mime: string) => EXT[mime] ?? "bin";

/** `taken` guarda os caminhos já usados. Compara sem maiúsculas: no Windows e no Mac são o mesmo ficheiro. */
export function uniquePath(taken: Set<string>, folder: string, stem: string, ext: string): string {
  let path = `${folder}/${stem}.${ext}`;
  for (let n = 2; taken.has(path.toLowerCase()); n++) path = `${folder}/${stem}_${n}.${ext}`;
  taken.add(path.toLowerCase());
  return path;
}

export const exportPath = (taken: Set<string>, d: { issueDate: string; supplier: string | null; number: string | null; category: string | null; mime: string }) =>
  uniquePath(
    taken,
    safeSegment(d.category, "Sem-categoria"),
    `${d.issueDate}_${safeSegment(d.supplier, "Sem-fornecedor")}_${safeSegment(d.number, "sem-numero", 40)}`,
    fileExtension(d.mime),
  );

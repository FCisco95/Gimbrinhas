import { isIsoDate } from "@/domain/dates";
import { toCents } from "@/domain/money";
import { DOC_TYPES } from "@/db/schema";

/*
 * Código QR da AT (Portaria 195/2020, especificação v1.1). Ver docs/pesquisa.md, secção 1.
 * Campos "código:valor" separados por "*"; euros com ponto decimal; data AAAAMMDD.
 */

export type AtDocType = Exclude<(typeof DOC_TYPES)[number], "DR">;

export type AtQr = {
  supplierNif: string;
  buyerNif: string;
  /** Tipo como vem no QR (FT, FS, FR, NC, ND, GT, ...). */
  docType: string;
  /** O mesmo tipo, se a app o souber registar. */
  appDocType: AtDocType | null;
  cancelled: boolean;
  date: string;
  number: string;
  atcud: string | null;
  netCents: number;
  /** Total de impostos (campo N): IVA e Imposto do Selo. */
  vatCents: number;
  totalCents: number;
  /** Todos os campos, tal como lidos. */
  fields: Record<string, string>;
  warnings: string[];
  raw: string;
};

const APP_TYPES: readonly string[] = ["FT", "FS", "FR", "NC", "ND"] satisfies AtDocType[];

function amount(value: string | undefined): number | null {
  if (value === undefined || !/^\d{1,13}(\.\d{1,2})?$/.test(value)) return null;
  return toCents(Number(value));
}

/** null quando o texto não é um QR da AT (ou está incompleto ao ponto de não servir). */
export function parseAtQr(text: string): AtQr | null {
  const raw = text.trim();
  if (!raw.startsWith("A:") || raw.length > 2000 || /\p{Cc}/u.test(raw)) return null;

  const fields: Record<string, string> = {};
  for (const part of raw.split("*")) {
    const m = /^\s*([A-S]|[IJK][1-8])\s*:([\s\S]*)$/.exec(part);
    if (!m || m[1] in fields) return null;
    fields[m[1]] = m[2].trim();
  }

  const { A: supplierNif, B: buyerNif = "", D: docType, E: state = "N", G: number, H: atcud } = fields;
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(fields.F ?? "");
  const iso = date ? `${date[1]}-${date[2]}-${date[3]}` : "";
  const vatCents = amount(fields.N);
  const totalCents = amount(fields.O);
  if (!/^\d{9}$/.test(supplierNif ?? "") || !/^[A-Z]{2}$/.test(docType ?? "") || !isIsoDate(iso) || !number || number.length > 60) return null;
  if (vatCents === null || totalCents === null || vatCents > totalCents) return null;

  const appDocType = APP_TYPES.includes(docType) ? (docType as AtDocType) : null;
  const cancelled = state === "A";
  const warnings: string[] = [];
  if (!appDocType) warnings.push(`O documento é do tipo ${docType}, que não é uma fatura. Confirma antes de registar.`);
  if (cancelled) warnings.push("O QR diz que este documento foi anulado pelo fornecedor. Não o confirmes.");

  return { supplierNif, buyerNif, docType, appDocType, cancelled, date: iso, number, atcud: atcud || null, netCents: totalCents - vatCents, vatCents, totalCents, fields, warnings, raw };
}

import { createHash } from "node:crypto";
import { asc, eq, sql } from "drizzle-orm";
import { withOrg, type Db, type Tx } from "@/db/client";
import { documents, invoices, organizations, suppliers, type ExtractionInfo } from "@/db/schema";
import { invoiceInput, type InvoiceInput, type LineInput } from "@/domain/invoice-input";
import { formatDate } from "@/domain/dates";
import { formatEuro } from "@/domain/money";
import { isValidNif } from "@/domain/nif";
import { normalizeKey } from "@/domain/text";
import { UserError } from "./errors";
import { extractWithAi, type Extracted, type ExtractedLine } from "./extraction/ai";
import { findAtQr } from "./extraction/decode-qr";
import type { AtQr } from "./extraction/qr";
import { createDraft, matchKnownItems } from "./invoices";

/* Entrada de documentos: ficheiro → QR e IA → fatura por rever. */

export const MAX_FILE_BYTES = 4_000_000;

export type IntakeSource = "upload" | "photo" | "email" | "sample";
export type IntakeFile = { bytes: Uint8Array; filename: string; source: IntakeSource };
export type IntakeOptions = {
  /** Se o mesmo ficheiro já existir na organização, devolve a fatura existente em vez de criar outra. */
  skipKnownFile?: boolean;
  /** Exemplos: as linhas vêm de um ficheiro e a data é ajustada para parecer recente. */
  sample?: { supplierName: string; lines: ExtractedLine[]; issueDate: string };
  /** Ids fixos, para a demonstração ser igual em todas as instâncias. */
  ids?: { document: string; invoice: string };
  /** Substituível nos testes. */
  readWithAi?: typeof extractWithAi;
};

export function detectMime(b: Uint8Array): "application/pdf" | "image/jpeg" | "image/png" | "image/webp" {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp" && /^(hei|hev|mif1|msf1)/.test(ascii(8, 12)))
    throw new UserError("Fotos HEIC não se conseguem ler. No iPhone: Definições, Câmara, Formatos, Mais compatível. Ou tira uma captura de ecrã.");
  throw new UserError("Só aceito PDF, JPEG, PNG ou WebP.");
}

async function findKnown(tx: Tx, sha256: string): Promise<string | null> {
  const [row] = await tx.select({ id: invoices.id }).from(documents).innerJoin(invoices, eq(invoices.documentId, documents.id))
    .where(eq(documents.sha256, sha256)).orderBy(asc(invoices.createdAt)).limit(1);
  return row?.id ?? null;
}

export async function ingestDocument(
  ctx: { db: Db; orgId: string },
  file: IntakeFile,
  opts: IntakeOptions = {},
): Promise<{ invoiceId: string; existing: boolean }> {
  const { bytes, source } = file;
  if (!bytes.length) throw new UserError("O ficheiro está vazio.");
  if (bytes.length > MAX_FILE_BYTES) throw new UserError("O ficheiro passa os 4 MB. Comprime-o ou envia uma fotografia.");
  const mime = detectMime(bytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const filename = file.filename.replace(/[\p{Cc}/\\]+/gu, " ").trim().slice(-120) || "documento";

  if (opts.skipKnownFile) {
    const known = await withOrg(ctx.db, ctx.orgId, (tx) => findKnown(tx, sha256));
    if (known) return { invoiceId: known, existing: true };
  }

  // O trabalho lento fica fora da transação.
  const warnings: string[] = [];
  const [search, ai] = await Promise.all([
    findAtQr(bytes, mime),
    opts.sample ? Promise.resolve(null) : (opts.readWithAi ?? extractWithAi)(bytes, mime).catch((e) => {
      console.error("leitura automática falhou:", e instanceof Error ? e.name : "erro");
      warnings.push("Não consegui ler as linhas automaticamente. Preenche-as à mão.");
      return null;
    }),
  ]);

  return withOrg(ctx.db, ctx.orgId, async (tx) => {
    if (opts.skipKnownFile) {
      // Duas entregas ao mesmo tempo (reenvios de email): a segunda espera e encontra a primeira.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.orgId + sha256}))`);
      const known = await findKnown(tx, sha256);
      if (known) return { invoiceId: known, existing: true };
    }
    const [org] = await tx.select({ nif: organizations.nif }).from(organizations).where(eq(organizations.id, ctx.orgId));
    const { input, extraction } = await assemble(tx, { qr: search.qr, ai, sample: opts.sample, orgNif: org?.nif ?? null, warnings: [...search.warnings, ...warnings] });

    const [doc] = await tx.insert(documents)
      .values({ id: opts.ids?.document, orgId: ctx.orgId, filename, mime, sizeBytes: bytes.length, sha256, bytes, source })
      .returning({ id: documents.id });
    const invoiceId = await createDraft(tx, ctx.orgId, input, {
      id: opts.ids?.invoice, source, documentId: doc.id, atcud: search.qr?.atcud ?? null, qrRaw: search.qr?.raw ?? null, extraction,
    });
    return { invoiceId, existing: false };
  });
}

type Gathered = { qr: AtQr | null; ai: Extracted | null; sample?: IntakeOptions["sample"]; orgNif: string | null; warnings: string[] };

async function assemble(tx: Tx, g: Gathered): Promise<{ input: InvoiceInput; extraction: ExtractionInfo }> {
  const { qr, ai, sample, warnings } = g;
  if (qr) warnings.push(...qr.warnings);

  // O QR é emitido pelo programa de faturação: ganha sempre à leitura da imagem.
  if (qr && ai) {
    const differs = <T extends string | number>(label: string, a: T | null, b: T | null, show: (v: T) => string = String) => {
      if (a !== null && b !== null && a !== b) warnings.push(`${label}: o QR diz ${show(a)}, a leitura da imagem diz ${show(b)}. Ficou o do QR.`);
    };
    differs("NIF do fornecedor", qr.supplierNif, ai.supplierNif);
    differs("Número", qr.number && normalizeKey(qr.number).replace(/ /g, ""), ai.number && normalizeKey(ai.number).replace(/ /g, ""));
    differs("Data", qr.date, ai.date, formatDate);
    differs<string>("Tipo de documento", qr.appDocType, ai.docType);
    differs("Total", qr.totalCents, ai.totalCents, formatEuro);
    differs("IVA", qr.vatCents, ai.vatCents, formatEuro);
  }

  const docType = qr?.appDocType ?? ai?.docType ?? "FT";
  const issueDate = sample?.issueDate ?? qr?.date ?? ai?.date ?? null;
  if (sample) warnings.push("Exemplo inventado: a data foi ajustada para esta semana.");

  let totalCents = qr?.totalCents ?? ai?.totalCents ?? null;
  let vatCents = qr?.vatCents ?? ai?.vatCents ?? null;
  let netCents = qr?.netCents ?? ai?.netCents ?? null;
  if (totalCents === null && netCents !== null && vatCents !== null) totalCents = netCents + vatCents;
  if (totalCents !== null && netCents === null && vatCents !== null) netCents = Math.max(0, totalCents - vatCents);
  if (totalCents !== null && vatCents === null && netCents !== null) vatCents = Math.max(0, totalCents - netCents);
  if ((totalCents ?? 0) > 100_000_000 || (netCents ?? 0) > 100_000_000) {
    warnings.push("Os valores lidos são grandes demais. Preenche-os à mão.");
    totalCents = vatCents = netCents = null;
  }

  const buyer = qr?.buyerNif || ai?.buyerNif || null;
  if (g.orgNif && buyer && buyer !== g.orgNif) {
    warnings.push(buyer === "999999990"
      ? "A fatura foi passada a consumidor final, sem o NIF do restaurante."
      : `A fatura foi passada ao NIF ${buyer}, que não é o do restaurante (${g.orgNif}).`);
  }

  // Fornecedor: primeiro pelo NIF, depois pelo nome.
  let supplierNif = qr?.supplierNif ?? ai?.supplierNif ?? null;
  if (supplierNif && (!isValidNif(supplierNif) || supplierNif === g.orgNif)) {
    warnings.push("O NIF do fornecedor lido não é válido. Escolhe o fornecedor.");
    supplierNif = null;
  }
  const name = sample?.supplierName ?? ai?.supplierName ?? null;
  const known = await tx.select({ id: suppliers.id, name: suppliers.name, nif: suppliers.nif }).from(suppliers);
  const match = (supplierNif ? known.find((s) => s.nif === supplierNif) : undefined)
    // Pelo nome só quando os NIF não se contradizem.
    ?? (name ? known.find((s) => normalizeKey(s.name) === normalizeKey(name) && (!s.nif || !supplierNif)) : undefined);
  let supplier: InvoiceInput["supplier"] = { kind: "none" };
  if (match) supplier = { kind: "existing", supplierId: match.id };
  else if (name || supplierNif) {
    supplier = { kind: "new", name: name ?? `Fornecedor ${supplierNif}`, nif: supplierNif };
    warnings.push("Fornecedor novo: confirma o nome e o NIF.");
  }

  const read: ExtractedLine[] = sample?.lines ?? ai?.lines ?? [];
  const matches = match ? await matchKnownItems(tx, match.id, read) : [];
  const lines: LineInput[] = read.map((l, i) => {
    const m = matches[i];
    return {
      description: l.description, quantity: l.quantity, unit: l.unit, netCents: l.netCents, vatRate: l.vatRate,
      item: m ? { kind: "existing", itemId: m.itemId, factor: m.factor } : { kind: "none" },
    };
  });
  if (ai?.droppedLines) warnings.push(`Ficaram ${ai.droppedLines} linhas por ler (descontos ou valores estranhos). Confirma no documento.`);
  if (lines.length && netCents !== null) {
    const sum = lines.reduce((a, l) => a + l.netCents, 0);
    if (Math.abs(sum - netCents) > 2) warnings.push(`As linhas somam ${formatEuro(sum)} e o valor sem IVA é ${formatEuro(netCents)}. Revê as linhas.`);
  }
  if (!qr) warnings.push(ai ? "Sem QR da AT: confirma os valores no documento." : "Não encontrei o QR da AT. Preenche os dados à mão ou tira outra fotografia.");

  const dueDate = ai?.dueDate && issueDate && ai.dueDate >= issueDate ? ai.dueDate : null;
  const input = invoiceInput.parse({
    supplier, docType, number: qr?.number ?? ai?.number ?? null, issueDate, dueDate, categoryId: null, locationId: null, creditedInvoiceId: null,
    netCents: netCents ?? 0, vatCents: vatCents ?? 0, totalCents: totalCents ?? 0, notes: null, lines,
  });
  return {
    input,
    extraction: { header: qr ? "qr" : ai ? "ai" : "none", lines: !lines.length ? "none" : sample ? "sample" : "ai", warnings: [...new Set(warnings)], packaging: read.map((l) => l.packaging) },
  };
}

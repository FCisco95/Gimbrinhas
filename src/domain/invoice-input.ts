import { z } from "zod";
import { BASE_UNITS, DOC_TYPES } from "@/db/schema";
import { isIsoDate } from "./dates";
import { isValidNif } from "./nif";

const cents = z.number().int().min(0).max(100_000_000);
const isoDate = z.string().refine(isIsoDate, "Data inválida");
export const nifSchema = z.string().refine(isValidNif, "NIF inválido");

export const lineInput = z.object({
  description: z.string().trim().min(1, "Falta a descrição").max(200),
  quantity: z.number().min(0).max(1_000_000),
  unit: z.string().trim().min(1).max(12),
  netCents: cents,
  vatRate: z.number().min(0).max(100).nullable(),
  /** Artigo existente, artigo novo a criar, ou nenhum (linha não acompanhada). */
  item: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("none") }),
    z.object({ kind: z.literal("existing"), itemId: z.uuid(), factor: z.number().positive().max(100_000) }),
    z.object({ kind: z.literal("new"), name: z.string().trim().min(1).max(120), baseUnit: z.enum(BASE_UNITS), factor: z.number().positive().max(100_000) }),
  ]),
});
export type LineInput = z.infer<typeof lineInput>;

export const invoiceInput = z.object({
  supplier: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("none") }),
    z.object({ kind: z.literal("existing"), supplierId: z.uuid() }),
    z.object({ kind: z.literal("new"), name: z.string().trim().min(1).max(120), nif: nifSchema.nullable() }),
  ]),
  docType: z.enum(DOC_TYPES),
  number: z.string().trim().max(60).nullable(),
  issueDate: isoDate.nullable(),
  dueDate: isoDate.nullable(),
  categoryId: z.uuid().nullable(),
  locationId: z.uuid().nullable(),
  creditedInvoiceId: z.uuid().nullable(),
  netCents: cents,
  vatCents: cents,
  totalCents: cents,
  notes: z.string().trim().max(1000).nullable(),
  lines: z.array(lineInput).max(300),
});
export type InvoiceInput = z.infer<typeof invoiceInput>;

export const paymentInput = z.object({
  amountCents: z.number().int().positive().max(100_000_000),
  paidOn: isoDate,
  method: z.enum(["transfer", "direct_debit", "cash", "card", "mbway", "other"]),
});
export type PaymentInput = z.infer<typeof paymentInput>;

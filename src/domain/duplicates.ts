import { daysBetween } from "./dates";

export type DuplicateProbe = {
  id: string; supplierId: string | null; docType: string; numberKey: string | null; atcud: string | null;
  totalCents: number; issueDate: string | null; sha256: string | null; recurringId: string | null;
};
export type DuplicateReason = "file" | "number" | "amount";

/**
 * "file" e "number" são praticamente certos; "amount" (mesmo valor a ±3 dias) é só suspeita:
 * o padeiro entrega o mesmo todos os dias, por isso nunca bloqueia sozinho.
 */
export function duplicateReason(a: DuplicateProbe, b: DuplicateProbe): DuplicateReason | null {
  if (a.id === b.id) return null;
  if (a.atcud && a.atcud !== "0" && a.atcud === b.atcud && a.supplierId === b.supplierId) return "number";
  const sameKind = a.supplierId !== null && a.supplierId === b.supplierId && a.docType === b.docType;
  if (sameKind && a.numberKey && a.numberKey === b.numberKey) return "number";
  // Depois do número: um ficheiro igual pode ser aceite, um número igual nunca.
  if (a.sha256 && a.sha256 === b.sha256) return "file";
  if (!sameKind) return null;
  if (a.recurringId && a.recurringId === b.recurringId) return null;
  if (a.totalCents > 0 && a.totalCents === b.totalCents && a.issueDate && b.issueDate && Math.abs(daysBetween(a.issueDate, b.issueDate)) <= 3) return "amount";
  return null;
}
export const isStrongDuplicate = (r: DuplicateReason) => r !== "amount";

import { and, eq, lte } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { invoices, payments, recurringExpenses } from "@/db/schema";
import { addMonths } from "@/domain/dates";

const MONTHS = { monthly: 1, quarterly: 3, yearly: 12 } as const;

/**
 * Gera as despesas recorrentes vencidas até `today`. Pode correr as vezes que for preciso:
 * a linha fica bloqueada e o índice único (recorrente, data) impede repetições.
 */
export async function generateRecurring(tx: Tx, orgId: string, today: string): Promise<number> {
  const due = await tx.select().from(recurringExpenses).where(and(eq(recurringExpenses.active, true), lte(recurringExpenses.nextDate, today))).for("update");
  let created = 0;
  for (const r of due) {
    let next = r.nextDate;
    while (next <= today) {
      const rows = await tx.insert(invoices).values({
        orgId, supplierId: r.supplierId, categoryId: r.categoryId, locationId: r.locationId, recurringId: r.id,
        docType: "DR", number: r.description, issueDate: next, dueDate: next, netCents: r.netCents, vatCents: r.vatCents,
        totalCents: r.netCents + r.vatCents, status: "confirmed", confirmedAt: new Date(), source: "recurring",
      }).onConflictDoNothing().returning({ id: invoices.id });
      if (rows.length && r.autoPaid)
        await tx.insert(payments).values({ orgId, invoiceId: rows[0].id, amountCents: r.netCents + r.vatCents, paidOn: next, method: "direct_debit" });
      created += rows.length;
      next = addMonths(next, MONTHS[r.frequency], r.dayOfMonth);
    }
    await tx.update(recurringExpenses).set({ nextDate: next }).where(eq(recurringExpenses.id, r.id));
  }
  return created;
}

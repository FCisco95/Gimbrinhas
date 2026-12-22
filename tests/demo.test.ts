import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { organizations } from "@/db/schema";
import { openPglite, withOrg } from "@/db/client";
import { addDays, todayInLisbon } from "@/domain/dates";
import { SUPPLIER_NIFS_FOR_TEST, ensureDemoOrg } from "@/server/demo";
import { isValidNif } from "@/domain/nif";
import { findDuplicates } from "@/server/invoices";
import { listInvoices, listItems, priceRises } from "@/server/queries";

it("a demonstração mostra cada funcionalidade e isola visitantes", async () => {
  const db = await openPglite();
  const [v1, v2] = [randomUUID(), randomUUID()];
  const t0 = performance.now();
  await Promise.all([ensureDemoOrg(db, v1), ensureDemoOrg(db, v1)]);
  console.log("seed ms", Math.round(performance.now() - t0));
  await ensureDemoOrg(db, v2);
  const today = todayInLisbon();
  await withOrg(db, v1, async (tx) => {
    const review = await listInvoices(tx, { state: "review", today });
    expect(review).toHaveLength(1);
    expect((await findDuplicates(tx, review[0].id))[0].reason).toBe("number");
    expect((await priceRises(tx, { from: addDays(today, -14), minPct: 3 })).length).toBeGreaterThanOrEqual(3);
    expect((await listInvoices(tx, { state: "overdue", today })).length).toBeGreaterThan(0);
    expect(await listItems(tx, addDays(today, -365))).toHaveLength(11);
  });
  // Despejada para dar lugar a outros, a demonstração volta a nascer com os mesmos ids.
  const ids = () => withOrg(db, v1, async (tx) => (await listInvoices(tx, { today })).filter((i) => i.source === "sample").map((i) => i.id).sort());
  const before = await ids();
  await db.delete(organizations).where(eq(organizations.id, v1));
  await ensureDemoOrg(db, v1);
  expect(await ids()).toEqual(before);
  expect(SUPPLIER_NIFS_FOR_TEST.filter((n) => !isValidNif(n))).toEqual([]);
});

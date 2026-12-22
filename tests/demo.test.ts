import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { organizations } from "@/db/schema";
import { openPglite, withOrg } from "@/db/client";
import { addDays, todayInLisbon } from "@/domain/dates";
import { ensureDemoOrg, sampleInvoiceId, SHARED_DEMO_ORG, SUPPLIER_NIFS_FOR_TEST } from "@/server/demo";
import { generateRecurring } from "@/server/recurring";
import { SAMPLE_IDS } from "@/server/samples";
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

it("a demonstração só de consulta é igual em duas instâncias, exemplos incluídos", async () => {
  vi.stubEnv("COMANDA_DEMO", "1");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("DATABASE_URL", "");
  try {
    const instance = async () => {
      const db = await openPglite();
      await ensureDemoOrg(db, SHARED_DEMO_ORG);
      return withOrg(db, SHARED_DEMO_ORG, async (tx) => {
        const today = todayInLisbon();
        expect(await generateRecurring(tx, SHARED_DEMO_ORG, today)).toBe(0); // ids aleatórios ficavam diferentes
        return (await listInvoices(tx, { today })).map((i) => `${i.id} ${i.document_id} ${i.supplier_id} ${i.total_cents}`).sort();
      });
    };
    const a = await instance(); // em sequência: no mesmo processo partilham a fila de arranque
    const b = await instance();
    expect(a).toEqual(b);
    for (const id of SAMPLE_IDS) expect(a.some((x) => x.startsWith(sampleInvoiceId(SHARED_DEMO_ORG, id)))).toBe(true);
  } finally {
    vi.unstubAllEnvs();
  }
});

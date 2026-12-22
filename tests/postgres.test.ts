import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { expect, it } from "vitest";
import { openPostgres, withOrg } from "@/db/client";
import { documents } from "@/db/schema";
import { confirmInvoice, createDraft } from "@/server/invoices";
import { createOrganization } from "@/server/organizations";
import { listInvoices, priceRises, totals } from "@/server/queries";
import { input } from "./helpers";

/** O caminho de produção: driver postgres.js por rede e `pnpm db:migrate`, em vez do PGlite direto. */
it("funciona através do driver de produção", async () => {
  const server = new PGLiteSocketServer({ db: await PGlite.create(), port: 0, host: "127.0.0.1", maxConnections: 10 });
  await server.start();
  const url = `postgres://postgres:postgres@${server.getServerConn()}/postgres`;
  try {

    const code = await new Promise<number | null>((resolve) => spawn("node_modules/.bin/tsx", ["src/db/migrate.mts"], { env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" }).on("close", resolve));
    expect(code).toBe(0);
    const db = await openPostgres(url);
    const org = (await createOrganization(db, null, "Rede", randomUUID())).id;
    await withOrg(db, org, async (tx) => {
      await tx.insert(documents).values({ orgId: org, filename: "a.pdf", mime: "application/pdf", sizeBytes: 3, sha256: "x", bytes: new Uint8Array([1, 2, 255]), source: "upload" });
      expect([...(await tx.select().from(documents))[0].bytes]).toEqual([1, 2, 255]);
      await confirmInvoice(tx, org, await createDraft(tx, org, input(), { source: "manual", extraction: { header: "qr", lines: "none", warnings: ["é"] } }));
      const [inv] = await listInvoices(tx, { today: "2026-12-02" });
      expect(inv).toMatchObject({ total_cents: 1272, outstanding_cents: 1272, issue_date: "2026-12-01" });
      expect((await totals(tx, { from: "2026-12-01", to: "2026-12-31", prevFrom: "2026-11-01", prevTo: "2026-11-30", today: "2026-12-02" })).owed_cents).toBe(1272);
      expect(await priceRises(tx, { from: "2026-01-01", minPct: 3 })).toEqual([]);
    });
    await withOrg(db, randomUUID(), async (tx) => expect(await listInvoices(tx, { today: "2026-12-02" })).toEqual([]));
  } finally {
    await server.stop();
  }
});

import { randomUUID } from "node:crypto";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { expect, it } from "vitest";
import { withOrg, type Db } from "@/db/client";
import * as schema from "@/db/schema";
import { createOrganization } from "@/server/organizations";

it("funciona com um dono da base de dados sem superpoderes nem BYPASSRLS", async () => {
  const client = await PGlite.create();
  await client.exec("create role dono login createrole; grant all on schema public to dono; grant create on database postgres to dono; set role dono;");
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: path.resolve("drizzle") });
  const org = await createOrganization(db as unknown as Db, null, "Restaurante", randomUUID());
  const cats = await withOrg(db as unknown as Db, org.id, (tx) => tx.select().from(schema.categories));
  expect(cats).toHaveLength(7);
});

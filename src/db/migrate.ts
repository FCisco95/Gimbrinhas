import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Define DATABASE_URL. Sem ela, a base local (.data/pg) migra sozinha ao arrancar.");
const client = postgres(url, { max: 1, prepare: false });
await migrate(drizzle({ client }), { migrationsFolder: "drizzle" });
await client.end();
console.log("Migrações aplicadas.");

import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import * as schema from "@/db/schema";
import { createOrganization } from "./organizations";

/** Registo fechado por omissão: só a primeira conta se cria livremente, as seguintes exigem ALLOW_SIGNUP=1. */
export async function signupOpen(db: Db) {
  if (process.env.ALLOW_SIGNUP === "1") return true;
  return (await db.select({ id: schema.user.id }).from(schema.user).limit(1)).length === 0;
}

const build = (db: Db) =>
  betterAuth({
    appName: "Gimbrinhas",
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true, minPasswordLength: 10 },
    rateLimit: { enabled: true, storage: "database" },
    databaseHooks: {
      user: {
        create: {
          before: async () => {
            if (!(await signupOpen(db))) throw new APIError("FORBIDDEN", { message: "O registo está fechado." });
          },
          after: async (u) => {
            try {
              await createOrganization(db, u.id, "O meu restaurante");
            } catch (e) {
              // Um utilizador sem organização fechava o registo e deixava toda a gente de fora.
              await db.delete(schema.user).where(eq(schema.user.id, u.id));
              throw e;
            }
          },
        },
      },
    },
    plugins: [nextCookies()],
  });

let instance: Promise<ReturnType<typeof build>> | undefined;
export const getAuth = () => (instance ??= getDb().then(build));

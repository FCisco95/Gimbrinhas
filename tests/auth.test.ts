import { eq } from "drizzle-orm";
import { beforeAll, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { categories, locations, memberships, organizations, user } from "@/db/schema";
import { DEFAULT_CATEGORIES } from "@/server/organizations";

let db: Db;
// getAuth() usa getDb(): aqui é uma base PGlite em memória, com uma só ligação como em desenvolvimento.
vi.mock("@/db/client", async (original) => {
  const real = await original<typeof import("@/db/client")>();
  let shared: Promise<Db> | undefined;
  return { ...real, getDb: () => (shared ??= real.openPglite()) };
});

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = "segredo-apenas-para-testes-com-mais-de-32-caracteres";
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
  delete process.env.ALLOW_SIGNUP;
  db = await (await import("@/db/client")).getDb();
});

const body = (email: string) => ({ name: "Ana", email, password: "uma-palavra-passe-longa" });

it("o primeiro registo cria restaurante, local e categorias, sem bloquear", async () => {
  const { getAuth } = await import("@/server/auth");
  const result = await (await getAuth()).api.signUpEmail({ body: body("ana@exemplo.pt") });
  const [m] = await db.select().from(memberships).where(eq(memberships.userId, result.user.id));
  expect(m.role).toBe("owner");
  expect(await db.select().from(organizations)).toHaveLength(1);
  expect(await db.select().from(locations).where(eq(locations.orgId, m.orgId))).toHaveLength(1);
  expect(await db.select().from(categories).where(eq(categories.orgId, m.orgId))).toHaveLength(DEFAULT_CATEGORIES.length);
});

it("o segundo registo é recusado", async () => {
  const { getAuth } = await import("@/server/auth");
  await expect((await getAuth()).api.signUpEmail({ body: body("rui@exemplo.pt") })).rejects.toThrow(/fechado/);
  expect(await db.select().from(user)).toHaveLength(1);
  expect(await db.select().from(organizations)).toHaveLength(1);
});

it("por HTTP, registo fechado responde igual exista ou não o email, e entrar funciona", async () => {
  const { POST } = await import("@/app/api/auth/[...all]/route");
  const post = (path: string, data: object) => POST(new Request(`http://localhost:3000/api/auth/${path}`, {
    method: "POST", body: JSON.stringify(data), headers: { "content-type": "application/json", origin: "http://localhost:3000" },
  }));
  const [a, b] = [await post("sign-up/email", body("ana@exemplo.pt")), await post("sign-up/email", body("rui@exemplo.pt"))];
  expect([a.status, b.status]).toEqual([403, 403]);
  expect(await a.json()).toEqual(await b.json());
  const ok = await post("sign-in/email", body("ana@exemplo.pt"));
  expect(ok.status).toBe(200);
  expect(ok.headers.get("set-cookie")).toContain("session_token");
});

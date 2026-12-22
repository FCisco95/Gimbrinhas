import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/inbound/resend/route";
import { openPglite, withOrg, type Db } from "@/db/client";
import { invoices, organizations } from "@/db/schema";
import { createOrganization } from "@/server/organizations";

const KEY = Buffer.from("segredo-de-teste-com-32-bytes!!!");
let db: Db;
let org: { id: string; inboxToken: string };
const calls = vi.fn();

beforeAll(async () => {
  db = await openPglite();
  (globalThis as { comandaDb?: Promise<Db> }).comandaDb = Promise.resolve(db);
  org = await createOrganization(db, null, "Teste", randomUUID());
  vi.stubEnv("RESEND_WEBHOOK_SECRET", `whsec_${KEY.toString("base64")}`);
  vi.stubEnv("RESEND_API_KEY", "re_teste");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("COMANDA_DEMO", "");
  const image = await readFile("samples/azeite.png");
  vi.stubGlobal("fetch", async (url: string) => {
    calls(url);
    return url.startsWith("https://api.resend.com/")
      ? Response.json({ object: "list", data: [
          { filename: "fatura.png", size: image.length, content_type: "image/png", content_disposition: "attachment", download_url: "https://cdn.resend.app/a" },
          { filename: "logo.png", size: 900, content_type: "image/png", content_disposition: "inline", download_url: "https://cdn.resend.app/logo" },
        ] })
      : new Response(new Uint8Array(image));
  });
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function request(to: string, opts: { sign?: boolean; age?: number; body?: string } = {}) {
  const body = opts.body ?? JSON.stringify({ type: "email.received", data: { email_id: "56761188-7520-42d8-8898-ff6fc54ce618", to: [to] } });
  const id = "msg_1";
  const ts = String(Math.floor(Date.now() / 1000) - (opts.age ?? 0));
  const signature = createHmac("sha256", opts.sign === false ? "outra" : KEY).update(`${id}.${ts}.${body}`).digest("base64");
  return new Request("http://localhost/api/inbound/resend", { method: "POST", body, headers: { "svix-id": id, "svix-timestamp": ts, "svix-signature": `v1,AAAA v1,${signature}` } });
}
const count = () => withOrg(db, org.id, async (tx) => (await tx.select().from(invoices).where(eq(invoices.source, "email"))).length);

describe("faturas por email", () => {
  it("recusa assinatura errada, antiga ou sem segredo, antes de qualquer trabalho", async () => {
    const to = `${org.inboxToken}@x.resend.app`;
    expect((await POST(request(to, { sign: false }))).status).toBe(401);
    expect((await POST(request(to, { age: 3600 }))).status).toBe(401);
    const secret = process.env.RESEND_WEBHOOK_SECRET!;
    vi.stubEnv("RESEND_WEBHOOK_SECRET", "");
    expect((await POST(request(to))).status).toBe(503);
    vi.stubEnv("RESEND_WEBHOOK_SECRET", secret);
    expect(calls).not.toHaveBeenCalled();
    expect(await count()).toBe(0);
  });
  it("endereço desconhecido: 200 e nada", async () => {
    expect((await POST(request("0000000000000000@x.resend.app"))).status).toBe(200);
    expect(calls).not.toHaveBeenCalled();
  });
  it("cria a fatura uma só vez, mesmo com reenvios", async () => {
    const to = `Faturas <${org.inboxToken.toUpperCase()}@x.resend.app>`;
    const both = await Promise.all([POST(request(to)), POST(request(to))]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await POST(request(to))).status).toBe(200);
    expect(await count()).toBe(1);
    expect(calls).not.toHaveBeenCalledWith("https://cdn.resend.app/logo");
    const [row] = await db.select().from(organizations).where(eq(organizations.id, org.id));
    expect(row.inboxToken).toBe(org.inboxToken);
  });
  it("está desligado na demonstração", async () => {
    vi.stubEnv("COMANDA_DEMO", "1");
    expect((await POST(request(`${org.inboxToken}@x.resend.app`))).status).toBe(404);
    vi.stubEnv("COMANDA_DEMO", "");
  });
});

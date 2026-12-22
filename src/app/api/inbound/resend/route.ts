import { inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, isDemo } from "@/db/client";
import { organizations } from "@/db/schema";
import { UserError } from "@/server/errors";
import { ingestDocument, MAX_FILE_BYTES } from "@/server/intake";
import { verifySignature } from "./verify";

/*
 * Faturas por email (Resend inbound). O webhook traz só metadados; os anexos pedem-se à API.
 * O endereço é <inbox_token>@domínio. Nunca registar remetentes, assuntos ou nomes de ficheiros.
 */

export const maxDuration = 60;

const MAX_ATTACHMENTS = 10;
const addresses = z.array(z.string().max(320)).max(100).nullish();
const event = z.object({
  type: z.string(),
  data: z.object({ email_id: z.string().regex(/^[\w-]{1,64}$/).optional(), to: addresses, cc: addresses, bcc: addresses, received_for: addresses }),
});
const attachmentList = z.object({
  data: z.array(z.object({
    filename: z.string().nullish(),
    size: z.number().nullish(),
    content_type: z.string().nullish(),
    content_disposition: z.string().nullish(),
    download_url: z.url({ protocol: /^https$/ }),
  })),
});

const reply = (status: number) => new Response(null, { status });

/** "Faturas <abc123@x.resend.app>" → "abc123" */
const localPart = (address: string) => (/<([^<>]*)>\s*$/.exec(address)?.[1] ?? address).trim().split("@")[0].toLowerCase();

export async function POST(request: Request) {
  if (isDemo()) return reply(404);
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return reply(503);
  if (Number(request.headers.get("content-length") ?? 0) > 1_000_000) return reply(413);
  const body = await request.text();
  if (body.length > 1_000_000 || !verifySignature(body, request.headers, secret)) return reply(401);

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return reply(400);
  }
  const parsed = event.safeParse(json);
  if (!parsed.success) return reply(400);
  const { type, data } = parsed.data;
  if (type !== "email.received" || !data.email_id) return reply(200);

  const tokens = [...new Set([data.to, data.cc, data.bcc, data.received_for].flatMap((l) => l ?? []).map(localPart).filter((t) => /^[a-z0-9]{8,64}$/.test(t)))];
  if (!tokens.length) return reply(200);
  const db = await getDb();
  // Única leitura fora de withOrg: descobrir a que organização pertence o endereço.
  const orgs = await db.select({ id: organizations.id }).from(organizations).where(inArray(organizations.inboxToken, tokens));
  if (!orgs.length) return reply(200);

  // Falhas passageiras devolvem 5xx: o Resend volta a tentar e o que já entrou é ignorado.
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return reply(503);
  try {
    const res = await fetch(`https://api.resend.com/emails/receiving/${data.email_id}/attachments`, {
      headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`lista de anexos: ${res.status}`);
    const list = attachmentList.parse(await res.json()).data
      .filter((a) => /^(application\/(pdf|octet-stream)|image\/)/i.test(a.content_type ?? "application/octet-stream"))
      // Logótipos de assinatura: imagens pequenas dentro do texto.
      .filter((a) => !(a.content_disposition === "inline" && a.content_type?.startsWith("image/") && (a.size ?? 0) < 40_000))
      .filter((a) => (a.size ?? 0) <= MAX_FILE_BYTES)
      .slice(0, MAX_ATTACHMENTS);

    let failed = false;
    for (const a of list) {
      const file = await fetch(a.download_url, { signal: AbortSignal.timeout(15_000) });
      if (!file.ok) throw new Error(`descarga de anexo: ${file.status}`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      for (const org of orgs) {
        try {
          await ingestDocument({ db, orgId: org.id }, { bytes, filename: a.filename ?? "anexo", source: "email" }, { skipKnownFile: true });
        } catch (e) {
          // Tipo não suportado ou ficheiro grande: repetir não resolve.
          if (e instanceof UserError) continue;
          console.error("anexo falhou:", e instanceof Error ? e.name : "erro");
          failed = true; // os outros anexos entram na mesma
        }
      }
    }
    if (failed) return reply(500);
  } catch (e) {
    console.error("email de faturas falhou:", e instanceof Error ? e.name : "erro");
    return reply(500);
  }
  return reply(200);
}

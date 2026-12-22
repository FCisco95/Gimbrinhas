import { eq } from "drizzle-orm";
import { contentDisposition, DOCUMENT_TYPES, isUuid } from "@/components/invoice/logic";
import { documents } from "@/db/schema";
import { run } from "@/server/context";

const notFound = () => new Response("Documento não encontrado.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** O ficheiro da fatura. A RLS garante que só sai o que é da organização de quem pede. */
export async function GET(_request: Request, ctx: RouteContext<"/api/documentos/[id]">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFound();
  const doc = await run(async (tx) => (await tx.select().from(documents).where(eq(documents.id, id)))[0]);
  // Um tipo fora da lista nunca é servido: o browser podia interpretá-lo como página.
  if (!doc || !DOCUMENT_TYPES.includes(doc.mime)) return notFound();
  return new Response(new Uint8Array(doc.bytes), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Length": String(doc.bytes.byteLength),
      "Content-Disposition": contentDisposition(doc.filename),
      "Cache-Control": "private, no-store",
      // Sem scripts. `object-src` e os estilos são o que o visualizador de PDF e de imagens do browser pede.
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'",
    },
  });
}

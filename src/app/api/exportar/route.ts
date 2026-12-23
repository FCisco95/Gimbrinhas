import { z } from "zod";
import { isIsoDate } from "@/domain/dates";
import { run } from "@/server/context";
import { buildExport } from "@/server/export";

const date = z.string().refine(isIsoDate);
const query = z.object({ de: date, ate: date }).refine((q) => q.de <= q.ate);

export async function GET(request: Request) {
  const q = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return new Response("Período inválido. Volta a Contabilista e escolhe as datas.", { status: 400 });
  const zip = await run((tx) => buildExport(tx, q.data.de, q.data.ate));
  // Aos bocados: há alojamentos que limitam respostas inteiras a poucos MB, mas não as contínuas.
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= zip.length) return c.close();
      c.enqueue(zip.subarray(at, (at += 262_144)));
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="gimbrinhas_${q.data.de}_${q.data.ate}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}

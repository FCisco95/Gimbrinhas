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
  return new Response(zip as Uint8Array<ArrayBuffer>, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="comanda_${q.data.de}_${q.data.ate}.zip"`,
      "Cache-Control": "private, no-store",
    },
  });
}

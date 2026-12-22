"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/lib/action";
import { isReadOnlyDemo } from "@/db/client";
import { getCtx } from "@/server/context";
import { sampleInvoiceId } from "@/server/demo";
import { UserError } from "@/server/errors";
import { ingestDocument, MAX_FILE_BYTES } from "@/server/intake";
import { loadSample, SAMPLE_IDS } from "@/server/samples";

/* Não usam `act`: a leitura do ficheiro é lenta e tem de ficar fora da transação. */

async function safely(fn: () => Promise<{ invoiceId: string }>): Promise<ActionResult<{ invoiceId: string }>> {
  try {
    const { invoiceId } = await fn();
    revalidatePath("/", "layout");
    return { ok: true, data: { invoiceId } };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error("entrada de documento falhou:", e instanceof Error ? e.name : "erro");
    return { ok: false, error: "Não foi possível ler o ficheiro. Tenta outra vez." };
  }
}

export async function uploadInvoice(form: FormData) {
  return safely(async () => {
    const ctx = await getCtx();
    // Recusado no servidor: a demonstração é pública e não recebe documentos verdadeiros.
    if (ctx.demo) throw new UserError("Na demonstração não se enviam ficheiros. Experimenta um dos exemplos.");
    const file = form.get("file");
    if (!(file instanceof File)) throw new UserError("Escolhe um ficheiro.");
    if (file.size > MAX_FILE_BYTES) throw new UserError("O ficheiro passa os 4 MB. Comprime-o ou envia uma fotografia.");
    const source = form.get("source") === "photo" ? "photo" : "upload";
    return ingestDocument(ctx, { bytes: new Uint8Array(await file.arrayBuffer()), filename: file.name, source });
  });
}

export async function trySample(id: string) {
  return safely(async () => {
    const ctx = await getCtx();
    if (!ctx.demo) throw new UserError("Os exemplos só existem na demonstração.");
    if (isReadOnlyDemo()) return { invoiceId: sampleInvoiceId(ctx.orgId, z.enum(SAMPLE_IDS).parse(id)) };
    const sample = await loadSample(z.enum(SAMPLE_IDS).parse(id));
    return ingestDocument(ctx, sample.file, sample.opts);
  });
}

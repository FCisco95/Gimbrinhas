import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import type { Tx } from "@/db/client";
import type { ActionResult } from "@/lib/action";
import { run, type Ctx } from "./context";
import { UserError } from "./errors";

/** Embrulha uma server action: sessão, transação da organização e erros legíveis. */
export async function act<T>(fn: (tx: Tx, ctx: Ctx) => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await run(fn) };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof UserError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? "Há um campo por corrigir." };
    console.error(e);
    return { ok: false, error: "Não foi possível guardar. Tenta outra vez." };
  }
}

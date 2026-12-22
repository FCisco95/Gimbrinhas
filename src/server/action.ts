import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { isReadOnlyDemo, type Tx } from "@/db/client";
import type { ActionResult } from "@/lib/action";
import { run, type Ctx } from "./context";
import { UserError } from "./errors";

/** Embrulha uma server action: sessão, transação da organização e erros legíveis. */
export async function act<T>(fn: (tx: Tx, ctx: Ctx) => Promise<T>): Promise<ActionResult<T>> {
  if (isReadOnlyDemo()) return { ok: false, error: "Esta demonstração é só para ver: não grava nada." };
  try {
    return { ok: true, data: await run(fn) };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof UserError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? "Há um campo por corrigir." };
    // Só o tipo e o código: a mensagem do Drizzle traz os parâmetros, que são dados do restaurante.
    const cause = e instanceof Error ? (e.cause as { code?: string; constraint?: string } | undefined) : undefined;
    console.error("ação falhou:", e instanceof Error ? e.name : "erro", cause?.code ?? "", cause?.constraint ?? "");
    if (process.env.NODE_ENV === "development") console.error(e);
    return { ok: false, error: "Não foi possível guardar. Tenta outra vez." };
  }
}

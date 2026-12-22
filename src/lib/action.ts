/** Resultado de uma server action. `error` é sempre texto para mostrar à pessoa. */
export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

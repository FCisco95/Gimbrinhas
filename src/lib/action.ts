/** Resultado de uma server action. `error` é sempre texto para mostrar à pessoa. */
export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Recusa normal da demonstração. Mostra-se como informação, não como erro. */
export const DEMO_MESSAGE = "Certo! Isto é uma demonstração, por isso não fica gravado. Na app a sério, ficava.";
export const errorTone = (message: string) => (message === DEMO_MESSAGE ? "info" : "alert");

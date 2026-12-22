"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/action";

/** Corre uma server action: estado de espera e erro legível, também quando a rede falha. */
export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const exec = <T,>(fn: () => Promise<ActionResult<T>>, done?: (data: T) => void) => {
    setError("");
    start(async () => {
      try {
        const r = await fn();
        if (r && !r.ok) setError(r.error);
        else if (r) done?.(r.data);
      } catch (e) {
        unstable_rethrow(e);
        setError("Sem ligação. Verifica a internet e tenta outra vez.");
      }
    });
  };
  return { pending, error, setError, exec };
}

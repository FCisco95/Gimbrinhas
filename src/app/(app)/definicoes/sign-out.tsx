"use client";

import { useState } from "react";
import { createAuthClient } from "better-auth/react";
import { Button, Notice } from "@/components/ui";

const auth = createAuthClient();

export function SignOut() {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  return (
    <div className="space-y-3">
      <Button variant="secondary" disabled={state === "busy"} onClick={async () => {
        setState("busy");
        const { error } = await auth.signOut().catch(() => ({ error: true }));
        if (error) setState("error");
        // Navegação completa de propósito: não pode ficar nada da sessão anterior em memória.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        else location.assign("/entrar");
      }}>Terminar sessão</Button>
      {state === "error" && <Notice tone="alert">Não foi possível sair. Tenta outra vez.</Notice>}
    </div>
  );
}

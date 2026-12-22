"use client";

import { useState, type FormEvent } from "react";
import { createAuthClient } from "better-auth/react";
import { Button, Field, Input, Notice } from "@/components/ui";

const auth = createAuthClient();

function message(mode: "in" | "up", status: number, code?: string) {
  if (status === 429) return "Demasiadas tentativas. Espera um minuto e tenta outra vez.";
  if (mode === "in") return status === 401 || status === 400 ? "Email ou palavra-passe errados." : "Não foi possível entrar. Tenta outra vez.";
  if (code === "SIGNUP_CLOSED") return "O registo está fechado.";
  if (code === "PASSWORD_TOO_SHORT") return "A palavra-passe precisa de 10 caracteres ou mais.";
  if (code === "PASSWORD_TOO_LONG") return "A palavra-passe é demasiado longa.";
  // Sem dizer se o email já existe.
  return "Não foi possível criar a conta. Verifica os dados ou tenta entrar.";
}

export function AuthForm({ mode }: { mode: "in" | "up" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    setBusy(true);
    setError(undefined);
    try {
      const { error } = mode === "in"
        ? await auth.signIn.email({ email, password })
        : await auth.signUp.email({ email, password, name: String(data.get("name")).trim() });
      // Navegação completa de propósito, já com o cookie de sessão.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      if (!error) return location.assign("/hoje");
      setError(message(mode, error.status, error.code));
    } catch {
      setError("Sem ligação. Verifica a internet e tenta outra vez.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} method="post" className="space-y-4">
      {mode === "up" && <Field label="O teu nome"><Input name="name" required maxLength={100} autoComplete="name" /></Field>}
      <Field label="Email"><Input type="email" name="email" required autoComplete="email" autoCapitalize="none" /></Field>
      <Field label="Palavra-passe" hint={mode === "up" ? "10 caracteres ou mais." : undefined}>
        <Input type="password" name="password" required minLength={mode === "up" ? 10 : undefined} autoComplete={mode === "up" ? "new-password" : "current-password"} />
      </Field>
      {error && <Notice tone="alert">{error}</Notice>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Um momento…" : mode === "in" ? "Entrar" : "Criar conta"}</Button>
    </form>
  );
}

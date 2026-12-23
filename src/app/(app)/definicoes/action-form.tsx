"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Button, Notice } from "@/components/ui";
import { errorTone, type ActionResult } from "@/lib/action";
import { cn } from "@/lib/cn";

/** Formulário de uma server action. Não limpa os campos quando há um erro. */
export function ActionForm({ action, children, submit = "Guardar", done = "Guardado.", reset = false, variant = "primary", className }: {
  action: (data: FormData) => Promise<ActionResult<unknown>>; children?: ReactNode; submit?: string; done?: string | null;
  reset?: boolean; variant?: "primary" | "secondary" | "quiet"; className?: string;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult<unknown>>();
  return (
    <form
      className={cn("space-y-3", className)}
      onChange={() => setResult(undefined)}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        start(async () => {
          const r = await action(data);
          setResult(r);
          if (r.ok && reset) form.reset();
        });
      }}
    >
      {children}
      {result && !result.ok && <Notice tone={errorTone(result.error)}>{result.error}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={variant} disabled={pending}>{pending ? "A guardar…" : submit}</Button>
        {result?.ok && done && <span role="status" className="font-semibold text-ok">{done}</span>}
      </div>
    </form>
  );
}

"use client";

import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { errorTone, type ActionResult } from "@/lib/action";
import { useAction } from "./use-action";

/** Ação destrutiva com confirmação na própria página. */
export function TwoStep({ label, question, confirmLabel, action, className }: {
  label: string; question: string; confirmLabel: string; action: () => Promise<ActionResult>; className?: string;
}) {
  const [asking, setAsking] = useState(false);
  const { pending, error, exec } = useAction();
  return (
    <div className={className}>
      {asking ? (
        <div role="group" aria-label={question} className="flex flex-wrap items-center gap-2">
          <p className="font-semibold">{question}</p>
          <Button variant="danger" autoFocus disabled={pending} onClick={() => exec(action, () => setAsking(false))}>{pending ? "Um momento…" : confirmLabel}</Button>
          <Button variant="secondary" disabled={pending} onClick={() => setAsking(false)}>Cancelar</Button>
        </div>
      ) : <Button variant="quiet" onClick={() => setAsking(true)}>{label}</Button>}
      {error && <Notice tone={errorTone(error)} className="mt-2">{error}</Notice>}
    </div>
  );
}

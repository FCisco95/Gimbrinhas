"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, Notice, Sheet } from "@/components/ui";
import { trySample } from "./actions";

export function Samples({ samples }: { samples: { id: string; title: string; hint: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [chosen, setChosen] = useState<string>();
  const [error, setError] = useState<string>();

  const open = (id: string) => {
    setChosen(id);
    setError(undefined);
    start(async () => {
      const res = await trySample(id).catch(() => ({ ok: false as const, error: "Sem ligação. Tenta outra vez." }));
      if (res.ok) router.push(`/faturas/${res.data.invoiceId}`);
      else setError(res.error);
    });
  };

  return (
    <>
      {error && <Notice tone="alert" className="mb-4">{error}</Notice>}
      <ul className="grid gap-3 sm:grid-cols-3">
        {samples.map((s) => (
          <li key={s.id}>
            <Sheet className="flex h-full flex-col gap-3 p-4">
              <div className="flex-1">
                <h2 className="text-lg font-semibold">{s.title}</h2>
                <p className="mt-1 text-ink-2">{s.hint}</p>
              </div>
              <Button onClick={() => open(s.id)} disabled={pending}>{pending && chosen === s.id ? "A ler…" : "Experimentar"}</Button>
            </Sheet>
          </li>
        ))}
      </ul>
    </>
  );
}

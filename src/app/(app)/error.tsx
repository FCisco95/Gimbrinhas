"use client";

import { Button, Empty } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <Empty title="Isto não correu bem" action={<Button onClick={reset}>Tentar outra vez</Button>}>Os teus dados não se perderam. Se voltar a acontecer, atualiza a página.</Empty>;
}

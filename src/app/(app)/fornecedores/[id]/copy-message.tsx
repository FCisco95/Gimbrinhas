"use client";

import { useRef, useState } from "react";
import { Button, inputClass } from "@/components/ui";

export function CopyMessage({ message }: { message: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState("");
  return (
    <div className="space-y-3">
      <textarea ref={box} key={message} aria-label="Mensagem para o fornecedor" defaultValue={message} rows={10} className={`${inputClass} py-2`} />
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={async () => {
          try {
            await navigator.clipboard.writeText(box.current!.value);
            setStatus("Copiada.");
          } catch {
            box.current!.select();
            setStatus("Não deu para copiar. O texto está selecionado: copia à mão.");
          }
        }}>Copiar mensagem</Button>
        <span role="status" className="font-semibold text-ok">{status}</span>
      </div>
    </div>
  );
}

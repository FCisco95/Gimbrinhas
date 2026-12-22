"use client";

import { Camera, FileUp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { buttonClass, Sheet, Tag } from "@/components/ui";
import { cn } from "@/lib/cn";
import { uploadInvoice } from "./actions";
import { compressPhoto, MAX_UPLOAD_BYTES } from "./compress";

type Item = { key: string; name: string; state: "waiting" | "sending" | "done" | "failed"; invoiceId?: string; error?: string };
type Source = "photo" | "upload";

export function Capture() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const lock = useRef(false);

  async function send(files: File[], source: Source) {
    if (!files.length || lock.current) return;
    lock.current = true;
    setBusy(true);
    const batch = files.map((file, i) => ({ file, key: `${Date.now()}-${i}` }));
    setItems((all) => [...batch.map(({ file, key }): Item => ({ key, name: file.name, state: "waiting" })), ...all]);
    const update = (key: string, patch: Partial<Item>) => setItems((all) => all.map((x) => (x.key === key ? { ...x, ...patch } : x)));

    for (const { file, key } of batch) {
      update(key, { state: "sending" });
      try {
        const ready = await compressPhoto(file);
        if (ready.size > MAX_UPLOAD_BYTES) {
          update(key, { state: "failed", error: "Passa os 4 MB. Comprime o ficheiro ou envia uma fotografia." });
          continue;
        }
        const form = new FormData();
        form.set("file", ready);
        form.set("source", source);
        const res = await uploadInvoice(form);
        if (!res.ok) {
          update(key, { state: "failed", error: res.error });
          continue;
        }
        update(key, { state: "done", invoiceId: res.data.invoiceId });
        if (batch.length === 1) router.push(`/faturas/${res.data.invoiceId}`);
      } catch {
        update(key, { state: "failed", error: "Falhou o envio. Confirma a ligação e tenta outra vez." });
      }
    }
    lock.current = false;
    setBusy(false);
  }

  function picked(e: ChangeEvent<HTMLInputElement>, source: Source) {
    const files = [...(e.target.files ?? [])];
    e.target.value = ""; // permite escolher o mesmo ficheiro outra vez
    void send(files, source);
  }
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void send([...e.dataTransfer.files], "upload");
  };

  return (
    <>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={cn("rounded-lg lg:border-2 lg:border-dashed lg:p-8", over ? "lg:border-carbon lg:bg-carbon-soft" : "lg:border-rule")}
      >
        <div className="mx-auto flex max-w-md flex-col gap-3">
          <label className={buttonClass("primary", cn("min-h-28 cursor-pointer flex-col text-lg focus-within:outline-2 focus-within:outline-carbon", busy && "pointer-events-none opacity-50"))}>
            <Camera size={32} aria-hidden />Tirar fotografia
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => picked(e, "photo")} disabled={busy} />
          </label>
          <label className={buttonClass("secondary", cn("min-h-14 cursor-pointer focus-within:outline-2 focus-within:outline-carbon", busy && "pointer-events-none opacity-50"))}>
            <FileUp size={20} aria-hidden />Escolher ficheiros
            <input type="file" multiple accept="application/pdf,image/*" className="sr-only" onChange={(e) => picked(e, "upload")} disabled={busy} />
          </label>
          <p className="text-center text-sm text-ink-2">
            PDF ou imagem, até 4 MB. Apanha o código QR inteiro.<span className="hidden lg:inline"> Também podes largar os ficheiros aqui.</span>
          </p>
        </div>
      </div>

      {items.length > 0 && (
        <Sheet className="mt-6">
          <ul aria-live="polite" className="divide-y divide-rule">
            {items.map((x) => (
              <li key={x.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                <span className="min-w-0 flex-1 truncate">{x.name}</span>
                {x.state === "waiting" && <Tag>Em espera</Tag>}
                {x.state === "sending" && <Tag tone="info">A ler…</Tag>}
                {x.state === "failed" && <Tag tone="alert">Falhou</Tag>}
                {x.state === "done" && <Link href={`/faturas/${x.invoiceId}`} className={buttonClass("quiet")}>Rever</Link>}
                {x.error && <p className="w-full text-sm text-alert">{x.error}</p>}
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}

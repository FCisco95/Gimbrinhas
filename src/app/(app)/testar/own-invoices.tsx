"use client";

import { Camera, FileUp } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { setGuided } from "@/components/guided/store";
import { Button, buttonClass, Tag } from "@/components/ui";
import { DOC_LABELS } from "@/components/invoice/logic";
import { formatDate } from "@/domain/dates";
import type { InvoiceCheck } from "@/domain/guided-test";
import { formatEuro } from "@/domain/money";
import { cn } from "@/lib/cn";
import type { AtQr } from "@/server/extraction/qr";
import { readQrHere } from "./read-qr";

type Item = { key: string; name: string; state: "reading" | "read" | "unread"; qr?: AtQr; photo?: string; check?: InvoiceCheck };
const count = (check: InvoiceCheck, by: 1 | -1) =>
  setGuided((s) => ({ ...s, invoices: { ...s.invoices, [check]: Math.max(0, s.invoices[check] + by) } }));

/** Leitura das faturas de quem testa, sem envio: serve para saber quantos QR se leem na vida real. */
export function OwnInvoices({ tested }: { tested: number }) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const nextKey = useRef(0);
  const patch = (key: string, p: Partial<Item>) => setItems((all) => all.map((x) => (x.key === key ? { ...x, ...p } : x)));

  async function picked(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    const batch = files.map((file) => ({ file, key: String(nextKey.current++) }));
    setItems((all) => [...batch.map(({ file, key }): Item => ({ key, name: file.name, state: "reading", photo: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined })), ...all]);
    for (const { file, key } of batch) {
      const qr = await readQrHere(file).catch(() => null);
      if (qr) patch(key, { state: "read", qr });
      else {
        patch(key, { state: "unread", check: "unread" });
        count("unread", 1);
      }
    }
    setBusy(false);
  }
  function check(item: Item, value: "right" | "wrong") {
    if (item.check === value) return;
    if (item.check) count(item.check, -1);
    count(value, 1);
    patch(item.key, { check: value });
  }
  function drop(item: Item) {
    if (item.check) count(item.check, -1);
    setItems((all) => all.filter((x) => x.key !== item.key));
  }
  const label = (variant: "primary" | "secondary") => buttonClass(variant, cn("min-h-12 flex-1 cursor-pointer whitespace-nowrap focus-within:outline-2 focus-within:outline-brand", busy && "pointer-events-none opacity-50"));

  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        <label className={label("primary")}>
          <Camera size={20} aria-hidden />Tirar fotografia
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={picked} disabled={busy} />
        </label>
        <label className={label("secondary")}>
          <FileUp size={20} aria-hidden />Escolher várias
          <input type="file" multiple accept="image/*,application/pdf" className="sr-only" onChange={picked} disabled={busy} />
        </label>
      </div>
      {!items.length && tested > 0 && <p className="mt-3 text-sm text-ink-2">Já testaste {tested} neste aparelho. Continuam a contar para o resultado.</p>}
      <ul aria-live="polite" className="mt-3 divide-y divide-rule">
        {items.map((x) => (
          <li key={x.key} className="py-3">
            {x.state === "reading" && <p className="flex justify-between gap-3"><span className="min-w-0 truncate">{x.name}</span><Tag tone="info">A ler…</Tag></p>}
            {x.state === "unread" && (
              <>
                <p className="flex justify-between gap-3"><span className="min-w-0 truncate">{x.name}</span><Tag tone="wait">Sem leitura</Tag></p>
                <p className="mt-1 text-sm text-ink-2">Não encontrei o código QR. Tenta mais perto, com luz e sem dobras. Se voltar a falhar, manda esta fatura com o resultado.</p>
                <Button variant="quiet" className="-ml-4" onClick={() => drop(x)}>Tirar da lista</Button>
              </>
            )}
            {x.qr && (
              <>
                <p className="flex justify-between gap-3 text-lg font-bold"><span className="min-w-0 break-words">{x.qr.number}</span><span className="shrink-0">{formatEuro(x.qr.totalCents)}</span></p>
                <div className="mt-1 flex items-start gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- imagem local, nunca sai do aparelho */}
                  {x.photo && <a href={x.photo} target="_blank" rel="noreferrer" className="shrink-0"><img src={x.photo} alt="Abrir a tua fatura" className="h-20 w-16 rounded border border-rule object-cover object-top" /></a>}
                  <p className="text-sm text-ink-2">{x.qr.appDocType ? DOC_LABELS[x.qr.appDocType] : `Documento ${x.qr.docType}`} de {formatDate(x.qr.date)} · IVA {formatEuro(x.qr.vatCents)} · NIF do fornecedor {x.qr.supplierNif}</p>
                </div>
                <div role="group" aria-label={`A leitura de ${x.qr.number} está certa?`} className="mt-2 flex items-center gap-2">
                  <span className="mr-auto font-semibold">Está igual à tua fatura?</span>
                  <Button variant={x.check === "right" ? "primary" : "secondary"} aria-pressed={x.check === "right"} onClick={() => check(x, "right")}>Sim</Button>
                  <Button variant={x.check === "wrong" ? "primary" : "secondary"} aria-pressed={x.check === "wrong"} onClick={() => check(x, "wrong")}>Não</Button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

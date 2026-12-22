"use client";

/* eslint-disable @next/next/no-img-element -- ficheiro privado e autenticado: o otimizador de imagens não o pode ir buscar. */

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { Button, buttonClass, Sheet } from "@/components/ui";
import { cn } from "@/lib/cn";

const ZOOMS = [1, 1.5, 2, 3, 4];

export type Doc = { id: string; mime: string; filename: string };

export function DocumentView({ doc, label = "documento" }: { doc: Doc; label?: string }) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(0);
  const src = `/api/documentos/${doc.id}`;
  const pdf = doc.mime === "application/pdf";
  return (
    <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
      <Button variant="secondary" className="w-full lg:hidden" aria-expanded={open} aria-controls={`doc-${doc.id}`} onClick={() => setOpen(!open)}>
        {open ? `Esconder ${label}` : `Ver ${label}`}
      </Button>
      <Sheet id={`doc-${doc.id}`} aria-label={`Documento: ${doc.filename}`} className={cn("mt-2 overflow-hidden lg:mt-0 lg:block", !open && "hidden")}>
        <div className="flex items-center justify-between gap-2 border-b border-rule px-2 py-1">
          {pdf ? <span /> : (
            <div className="flex items-center gap-1">
              <Button variant="quiet" className="min-w-11" aria-label="Afastar" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}><Minus size={18} aria-hidden /></Button>
              <span className="w-14 text-center text-sm" aria-live="polite">{ZOOMS[zoom] * 100}%</span>
              <Button variant="quiet" className="min-w-11" aria-label="Aproximar" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)}><Plus size={18} aria-hidden /></Button>
            </div>
          )}
          <a className={buttonClass("quiet")} href={src} target="_blank" rel="noreferrer">Abrir à parte</a>
        </div>
        {pdf ? <iframe src={`${src}#navpanes=0&view=FitH`} title={`Fatura em PDF: ${doc.filename}`} className="h-[70dvh] w-full lg:h-[82dvh]" /> : (
          <div tabIndex={0} className="max-h-[70dvh] overflow-auto bg-sunk lg:max-h-[82dvh]">
            <img src={src} alt={`Fotografia da fatura (${doc.filename})`} style={{ width: `${ZOOMS[zoom] * 100}%` }} className="max-w-none" />
          </div>
        )}
      </Sheet>
    </div>
  );
}

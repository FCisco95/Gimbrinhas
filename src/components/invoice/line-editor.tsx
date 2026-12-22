"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Field, Input, Select, Tag } from "@/components/ui";
import { formatDate } from "@/domain/dates";
import { formatEuro, formatPct, formatUnitPrice, parseEuroToCents } from "@/domain/money";
import { cn } from "@/lib/cn";
import { BASE, basePrice, defaultFactor, lastPrice, linkItem, numberText, type FormErrors, type ItemOption, type LineForm, type PastPrice, type Unit } from "./logic";

export function LineEditor({ line, index, items, history, supplierId, issueDate, errors, onChange, onBlurKey, onRemove }: {
  line: LineForm; index: number; items: ItemOption[]; history: PastPrice[]; supplierId: string; issueDate: string; errors: FormErrors;
  onChange: (patch: Partial<LineForm>) => void; onBlurKey: () => void; onRemove: () => void;
}) {
  const [toggled, setToggled] = useState(!line.description);
  const id = `line-${index}`;
  const invalid = Object.keys(errors).some((k) => k.startsWith(`${id}-`));
  const open = toggled || invalid;
  const item = items.find((i) => i.id === line.item);
  const base: Unit = item?.baseUnit ?? line.baseUnit;
  const price = line.item ? basePrice(line) : null;
  const previous = item ? lastPrice(history, supplierId, item.id, issueDate) : null;
  const change = price !== null && previous ? (price / previous.price - 1) * 100 : null;
  const cents = parseEuroToCents(line.net);
  // Uma linha já ligada e completa mostra-se numa só vista compacta.
  const linked = Boolean(item) && price !== null;
  const showLink = open || !linked;

  const text = (name: "description" | "quantity" | "unit" | "net" | "vatRate" | "factor" | "newName", label: string, extra: React.ComponentProps<"input"> = {}, className?: string) => (
    <Field label={label} error={errors[`${id}-${name}`]} className={className}>
      <Input id={`${id}-${name}`} value={line[name]} aria-invalid={Boolean(errors[`${id}-${name}`])} onChange={(e) => onChange({ [name]: e.target.value })} {...extra} />
    </Field>
  );

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{line.description || "Linha nova"}</p>
          <p className="text-sm text-ink-2">
            {line.quantity || "?"} {line.unit} · {cents === null ? "?" : formatEuro(cents)}
            {linked && !open && <> · {item!.name} a {formatUnitPrice(price!)}/{base}</>}
          </p>
          {!open && change !== null && Math.abs(change) >= 0.05 && <Tag tone={change > 0 ? "alert" : "ok"}>{formatPct(change)} que em {formatDate(previous!.date)}</Tag>}
          {!line.item && <Tag tone="wait">Sem artigo</Tag>}
        </div>
        <Button variant="quiet" aria-expanded={open} aria-label={`${open ? "Fechar" : "Editar"} linha ${index + 1}`} onClick={() => setToggled(!open)}>{open ? "Fechar" : "Editar"}</Button>
      </div>

      {open && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {text("description", "Descrição", { onBlur: onBlurKey, maxLength: 200 }, "col-span-2 sm:col-span-4")}
          {text("quantity", "Quantidade", { inputMode: "decimal" })}
          {text("unit", "Unidade", { onBlur: onBlurKey, maxLength: 12, autoCapitalize: "off" })}
          {text("net", "Valor sem IVA", { inputMode: "decimal" })}
          {text("vatRate", "IVA %", { inputMode: "decimal" })}
        </div>
      )}

      {showLink && (
        <div className={cn("mt-3 grid grid-cols-2 gap-3", !line.item && "sm:grid-cols-4")}>
          <Field label="Artigo" className="col-span-2">
            <Select value={line.item} onChange={(e) => onChange(linkItem(line, e.target.value, items))}>
              <option value="">Não acompanhar o preço</option>
              <option value="new">+ Artigo novo</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.baseUnit})</option>)}
            </Select>
          </Field>
          {line.item === "new" && <>
            {text("newName", "Nome do artigo", { maxLength: 120 })}
            <Field label="Mede-se em">
              <Select value={line.baseUnit} onChange={(e) => onChange({ baseUnit: e.target.value as Unit, factor: defaultFactor(line.unit, e.target.value as Unit) })}>
                {BASE.map((u) => <option key={u}>{u}</option>)}
              </Select>
            </Field>
          </>}
          {line.item && text("factor", `1 ${line.unit || "un"} = quantos ${base}?`, { inputMode: "decimal" }, "col-span-2")}
          {line.item && line.packaging?.baseUnit === base && line.factor === numberText(line.packaging.factor) && (
            <p className="col-span-full -mt-2 text-sm text-ink-2">Sugestão lida no documento. Muda se não for assim.</p>
          )}
        </div>
      )}

      {showLink && price !== null && (
        <p className="mt-2 text-sm" aria-live="polite">
          <strong>{formatUnitPrice(price)}/{base}</strong>
          {previous ? <> · antes {formatUnitPrice(previous.price)} em {formatDate(previous.date)} {change !== null && <Tag tone={change >= 0.05 ? "alert" : change <= -0.05 ? "ok" : "neutral"}>{formatPct(change)}</Tag>}</> : <span className="text-ink-2"> · primeira compra a este fornecedor</span>}
        </p>
      )}

      {open && <Button variant="quiet" className="mt-2 !text-alert" onClick={onRemove}><Trash2 size={16} aria-hidden />Tirar linha {index + 1}</Button>}
    </li>
  );
}

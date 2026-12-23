"use client";

import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { confirmAction, createAction, deleteAction, saveAction } from "@/app/(app)/faturas/actions";
import type { FormOptions } from "@/app/(app)/faturas/data";
import { Button, Field, Input, Notice, Select, Sheet } from "@/components/ui";
import { errorTone } from "@/lib/action";
import { formatDate } from "@/domain/dates";
import { formatEuro } from "@/domain/money";
import { normalizeDocNumber } from "@/domain/text";
import { LineEditor } from "./line-editor";
import { applyKnown, centsText, checkSums, DOC_LABELS, emptyLine, toInput, type DocType, type FormErrors, type InvoiceForm, type LineForm } from "./logic";
import { TwoStep } from "./two-step";
import { useAction } from "./use-action";

/** `blocked`: o mesmo número já está confirmado. `suspect`: parece repetida, pode aceitar-se. */
export type Duplicate = "blocked" | "suspect" | null;

export function ReviewForm({ id, initial, options, duplicate = null }: { id?: string; initial: InvoiceForm; options: FormOptions; duplicate?: Duplicate }) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  /** Nome corrigido de um fornecedor ainda sem faturas confirmadas; null = sem alteração. */
  const [rename, setRename] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { pending, error, exec } = useAction();
  const nextKey = useRef(0);
  const root = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (attempt) root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  const set = (patch: Partial<InvoiceForm>) => setForm((f) => ({ ...f, ...patch }));
  const setLine = (key: string, fn: (l: LineForm) => LineForm) => setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? fn(l) : l)) }));
  const sums = checkSums(form);
  const unlinked = form.lines.filter((l) => !l.item).length;
  // O bloqueio deixa de valer assim que se corrige o número ou o fornecedor.
  const blocked = duplicate === "blocked" && normalizeDocNumber(form.number) === normalizeDocNumber(initial.number) && form.supplierId === initial.supplierId;
  const creditable = options.creditable.filter((c) => c.supplierId === form.supplierId);

  const supplier = options.suppliers.find((s) => s.id === form.supplierId);
  const submit = (confirming: boolean) => {
    const newName = id && supplier?.renamable && rename !== null && rename.trim() !== supplier.name ? rename.trim() : null;
    if (newName === "") {
      setErrors({ rename: "Escreve o nome do fornecedor." });
      setAttempt((a) => a + 1);
      return;
    }
    const r = toInput(form, { suppliers: options.suppliers, items: options.items, confirming });
    if (!r.ok) {
      setErrors(r.errors);
      setAttempt((a) => a + 1);
      return;
    }
    setErrors({});
    if (!id) exec(() => createAction(r.input, confirming));
    else if (confirming) exec(() => confirmAction(id, r.input, duplicate === "suspect", newName));
    else exec(() => saveAction(id, r.input, newName));
  };

  const input = (name: "number" | "issueDate" | "dueDate" | "net" | "vat" | "total" | "supplierName" | "supplierNif" | "notes", label: string, extra: React.ComponentProps<"input"> = {}, className?: string, hint?: string) => (
    <Field label={label} error={errors[name]} hint={hint} className={className}>
      <Input value={form[name]} aria-invalid={Boolean(errors[name])} onChange={(e) => set({ [name]: e.target.value })} {...extra} />
    </Field>
  );
  const messages = [...new Set(Object.values(errors))];

  return (
    <form ref={root} className="min-w-0 space-y-4" noValidate onSubmit={(e) => e.preventDefault()}>
      <Sheet className="grid grid-cols-2 gap-3 p-4">
        <Field label="Fornecedor" error={errors.supplier} className="col-span-2">
          <Select value={form.supplierId} aria-invalid={Boolean(errors.supplier)} onChange={(e) => {
            const supplierId = e.target.value;
            setRename(null);
            setForm((f) => ({ ...f, supplierId, creditedInvoiceId: "", lines: f.lines.map((l) => applyKnown(l, supplierId, options.known)) }));
          }}>
            <option value="">Escolhe…</option>
            <option value="new">+ Fornecedor novo</option>
            {options.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}{s.nif ? ` · ${s.nif}` : ""}</option>)}
          </Select>
        </Field>
        {id && supplier?.renamable && (
          <Field label="Nome do fornecedor" className="col-span-2" error={errors.rename} hint="É novo: podes corrigir o nome.">
            <Input value={rename ?? supplier.name} aria-invalid={Boolean(errors.rename)} maxLength={120} onChange={(e) => setRename(e.target.value)} />
          </Field>
        )}
        {form.supplierId === "new" && <>
          {input("supplierName", "Nome", { maxLength: 120 }, "col-span-2 sm:col-span-1")}
          {input("supplierNif", "NIF", { inputMode: "numeric", maxLength: 11 }, "col-span-2 sm:col-span-1")}
        </>}
        <Field label="Tipo">
          <Select value={form.docType} onChange={(e) => set({ docType: e.target.value as DocType })}>
            {Object.entries(DOC_LABELS).filter(([k]) => k !== "DR" || initial.docType === "DR").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        {input("number", "Número", { maxLength: 60, autoCapitalize: "characters" })}
        {input("issueDate", "Data", { type: "date" })}
        {input("dueDate", "Vence em", { type: "date" }, undefined, form.dueDate ? undefined : "Vazio: prazo do fornecedor.")}
        <Field label="Categoria" className="col-span-2 sm:col-span-1">
          <Select value={form.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
            <option value="">A do fornecedor</option>
            {options.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        {options.locations.length > 1 && (
          <Field label="Espaço" className="col-span-2 sm:col-span-1">
            <Select value={form.locationId} onChange={(e) => set({ locationId: e.target.value })}>
              <option value="">Sem espaço</option>
              {options.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </Select>
          </Field>
        )}
        {form.docType === "NC" && (
          <Field label="Fatura que credita" className="col-span-2" hint={form.supplierId && form.supplierId !== "new" && creditable.length ? undefined : "Não há faturas confirmadas deste fornecedor."}>
            <Select value={form.creditedInvoiceId} onChange={(e) => set({ creditedInvoiceId: e.target.value })}>
              <option value="">Nenhuma</option>
              {creditable.map((c) => <option key={c.id} value={c.id}>{c.number ?? "Sem número"} · {c.issueDate && formatDate(c.issueDate)} · {formatEuro(c.totalCents)}</option>)}
            </Select>
          </Field>
        )}
        <div className="perforated col-span-2 grid grid-cols-3 gap-3 pt-3">
          {input("net", "Sem IVA", { inputMode: "decimal" })}
          {input("vat", "IVA", { inputMode: "decimal" })}
          {input("total", "Total", { inputMode: "decimal" })}
        </div>
        <div className="col-span-2 space-y-2" aria-live="polite">
          {sums.totalDiff !== null && (sums.totalOk
            ? <p className="text-sm font-semibold text-ok">As contas batem: sem IVA + IVA = total.</p>
            : <p className="rounded-md bg-alert-soft px-3 py-2 text-sm font-semibold text-alert">Sem IVA + IVA dá {sums.totalDiff > 0 ? "menos" : "mais"} {formatEuro(Math.abs(sums.totalDiff))} que o total.</p>)}
          {sums.linesDiff !== null && (sums.linesOk
            ? <p className="text-sm font-semibold text-ok">As linhas somam o valor sem IVA.</p>
            : <div className="flex flex-wrap items-center gap-2 rounded-md bg-copy-soft px-3 py-2 text-sm text-copy-ink">
                <span>As linhas somam {formatEuro(sums.linesSum!)}: {formatEuro(Math.abs(sums.linesDiff))} {sums.linesDiff > 0 ? "a mais" : "a menos"} que o valor sem IVA.</span>
                {!form.net.trim() && <Button variant="secondary" onClick={() => set({ net: centsText(sums.linesSum!) })}>Usar a soma</Button>}
              </div>)}
        </div>
      </Sheet>

      <Sheet aria-labelledby="linhas">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
          <h2 id="linhas" className="font-semibold">Linhas ({form.lines.length})</h2>
          {unlinked > 0 && <p className="text-sm text-ink-2">{unlinked} sem artigo. Podes deixar assim.</p>}
        </div>
        {form.lines.length > 0 && (
          <ul className="divide-y divide-rule border-t border-rule">
            {form.lines.map((l, i) => (
              <LineEditor key={l.key} line={l} index={i} items={options.items} history={options.history} supplierId={form.supplierId} issueDate={form.issueDate} errors={errors}
                onChange={(patch) => setLine(l.key, (old) => ({ ...old, ...patch }))}
                onBlurKey={() => setLine(l.key, (old) => applyKnown(old, form.supplierId, options.known))}
                onRemove={() => { setErrors({}); setForm((f) => ({ ...f, lines: f.lines.filter((x) => x.key !== l.key) })); }} />
            ))}
          </ul>
        )}
        <div className="border-t border-rule p-2">
          <Button variant="quiet" onClick={() => set({ lines: [...form.lines, emptyLine(`nova-${nextKey.current++}`)] })}><Plus size={18} aria-hidden />Juntar linha</Button>
        </div>
      </Sheet>

      {input("notes", "Notas", { maxLength: 1000 })}

      <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 space-y-2 rounded-lg border border-rule bg-paper p-3 shadow-lg lg:bottom-3">
        {(messages.length > 0 || error) && <Notice tone={errorTone(error)}>{error || messages.join(" ")}</Notice>}
        {blocked && <Notice tone="alert">Já está registada. Apaga esta ou corrige o número.</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-12 flex-1 basis-full sm:basis-auto" disabled={pending || blocked} onClick={() => submit(true)}>
            {pending ? "Um momento…" : duplicate === "suspect" ? "São diferentes, confirmar na mesma" : "Confirmar"}
          </Button>
          <Button variant="secondary" className="flex-1 sm:flex-none" disabled={pending} onClick={() => submit(false)}>Guardar para depois</Button>
          {id && <TwoStep label="Apagar" question="Apagar esta fatura?" confirmLabel="Sim, apagar" action={() => deleteAction(id)} />}
        </div>
      </div>
    </form>
  );
}

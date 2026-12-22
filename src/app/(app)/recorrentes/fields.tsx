"use client";

import { useState } from "react";
import { Field, Input, Select } from "@/components/ui";

export type Defaults = { supplierId: string; categoryId: string; description: string; net: string; vat: string; frequency: string; nextDate: string; autoPaid: boolean };

export function RecurringFields({ suppliers, categories, defaults, minDate }: {
  suppliers: { id: string; name: string }[]; categories: { id: string; name: string }[]; defaults: Defaults; minDate?: string;
}) {
  const [supplier, setSupplier] = useState(defaults.supplierId);
  return (
    <div className="grid gap-3 sm:grid-cols-2" onReset={() => setSupplier(defaults.supplierId)}>
      <Field label="Descrição" className="sm:col-span-2"><Input name="description" defaultValue={defaults.description} placeholder="Renda do espaço" required maxLength={120} /></Field>
      <Field label="Fornecedor">
        <Select name="supplierId" value={supplier} onChange={(e) => setSupplier(e.target.value)} required>
          <option value="" disabled>Escolhe…</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          <option value="new">+ Novo fornecedor</option>
        </Select>
      </Field>
      {supplier === "new" && <Field label="Nome do fornecedor"><Input name="supplierName" required maxLength={120} /></Field>}
      <Field label="Categoria">
        <Select name="categoryId" defaultValue={defaults.categoryId}>
          <option value="">Sem categoria</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </Field>
      <Field label="Valor sem IVA (€)"><Input name="netCents" defaultValue={defaults.net} inputMode="decimal" required /></Field>
      <Field label="IVA (€)" hint="Vazio = sem IVA."><Input name="vatCents" defaultValue={defaults.vat} inputMode="decimal" /></Field>
      <Field label="Repete">
        <Select name="frequency" defaultValue={defaults.frequency}>
          <option value="monthly">Todos os meses</option>
          <option value="quarterly">De 3 em 3 meses</option>
          <option value="yearly">Todos os anos</option>
        </Select>
      </Field>
      <Field label="Próxima data" hint="Repete neste dia. Em meses curtos, no último."><Input type="date" name="nextDate" defaultValue={defaults.nextDate} min={minDate} required /></Field>
      <label className="flex min-h-11 items-center gap-3 sm:col-span-2">
        <input type="checkbox" name="autoPaid" defaultChecked={defaults.autoPaid} className="size-5 accent-[var(--carbon)]" />
        <span>Débito direto: fica logo como paga</span>
      </label>
    </div>
  );
}

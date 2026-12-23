"use client";

import { useState } from "react";
import { addPaymentAction, removePaymentAction } from "@/app/(app)/faturas/actions";
import { Button, Field, Input, Notice, Select, Sheet } from "@/components/ui";
import { errorTone } from "@/lib/action";
import { formatDate } from "@/domain/dates";
import type { PaymentInput } from "@/domain/invoice-input";
import { formatEuro, parseEuroToCents } from "@/domain/money";
import { centsText, METHOD_LABELS } from "./logic";
import { TwoStep } from "./two-step";
import { useAction } from "./use-action";

type Payment = { id: string; amountCents: number; paidOn: string; method: PaymentInput["method"] };

export function Payments({ invoiceId, payments, outstandingCents, today }: { invoiceId: string; payments: Payment[]; outstandingCents: number; today: string }) {
  return (
    <Sheet aria-labelledby="pagamentos" className="p-4">
      <h2 id="pagamentos" className="font-semibold">Pagamentos</h2>
      {payments.length === 0 && <p className="mt-1 text-ink-2">Ainda não há pagamentos.</p>}
      <ul className="divide-y divide-rule">
        {payments.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 py-1">
            <span><strong>{formatEuro(p.amountCents)}</strong> · {formatDate(p.paidOn)} · {METHOD_LABELS[p.method]}</span>
            <TwoStep label="Remover" question="Remover este pagamento?" confirmLabel="Sim, remover" action={() => removePaymentAction(p.id)} />
          </li>
        ))}
      </ul>
      {/* A chave repõe o valor sugerido quando a dívida muda. */}
      {outstandingCents > 0 && <PaymentForm key={outstandingCents} invoiceId={invoiceId} outstandingCents={outstandingCents} today={today} />}
    </Sheet>
  );
}

function PaymentForm({ invoiceId, outstandingCents, today }: { invoiceId: string; outstandingCents: number; today: string }) {
  const [amount, setAmount] = useState(centsText(outstandingCents));
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState<PaymentInput["method"]>("transfer");
  const { pending, error, setError, exec } = useAction();
  return (
    <form className="perforated mt-3 grid grid-cols-2 gap-3 pt-3 sm:grid-cols-3" noValidate onSubmit={(e) => {
      e.preventDefault();
      const amountCents = parseEuroToCents(amount);
      if (!amountCents || amountCents <= 0) return setError("Escreve o valor pago, por exemplo 12,50.");
      if (!paidOn) return setError("Falta a data do pagamento.");
      exec(() => addPaymentAction(invoiceId, { amountCents, paidOn, method }));
    }}>
      <Field label="Valor"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Data"><Input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></Field>
      <Field label="Como" className="col-span-2 sm:col-span-1">
        <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentInput["method"])}>
          {Object.entries(METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      {error && <Notice tone={errorTone(error)} className="col-span-full">{error}</Notice>}
      <Button type="submit" className="col-span-full" disabled={pending}>{pending ? "Um momento…" : "Registar pagamento"}</Button>
    </form>
  );
}

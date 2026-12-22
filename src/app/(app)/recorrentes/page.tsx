import type { Metadata } from "next";
import { Empty, PageHeader, Sheet, Tag } from "@/components/ui";
import { formatDate, monthStart, todayInLisbon } from "@/domain/dates";
import { formatEuro } from "@/domain/money";
import { listCategories, listRecurring, listSupplierNames } from "@/server/catalog";
import { run } from "@/server/context";
import { ActionForm } from "../definicoes/action-form";
import { saveRecurringAction, toggleRecurringAction } from "./actions";
import { RecurringFields } from "./fields";

export const metadata: Metadata = { title: "Recorrentes" };
const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const FREQUENCY = { monthly: "todos os meses", quarterly: "de 3 em 3 meses", yearly: "todos os anos" };

export default async function Page() {
  const today = todayInLisbon();
  const { list, suppliers, categories } = await run(async (tx) => ({
    list: await listRecurring(tx), suppliers: await listSupplierNames(tx), categories: await listCategories(tx),
  }));
  const names = categories.map((c) => ({ id: c.id, name: c.name }));
  return (
    <div className="max-w-2xl">
      <PageHeader title="Recorrentes">Rendas e avenças. Entram sozinhas nas despesas, no dia certo.</PageHeader>
      <div className="space-y-6">
        <Sheet className="px-4 sm:px-6">
          {list.length === 0 && <Empty title="Ainda não tens despesas recorrentes">Junta a renda ou o contrato da luz aqui em baixo.</Empty>}
          <ul className="divide-y divide-rule">
            {list.map(({ r, supplier, category }) => (
              <li key={r.id} className="py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words font-bold">{r.description}</p>
                    <p className="break-words text-sm text-ink-2">{supplier} · {category ?? "Sem categoria"}</p>
                  </div>
                  <p className="shrink-0 text-right font-bold">{formatEuro(r.netCents + r.vatCents)}<span className="block text-sm font-normal text-ink-2">{FREQUENCY[r.frequency]}</span></p>
                </div>
                <p className="mt-2">{r.active ? <>Próxima: <strong>{formatDate(r.nextDate)}</strong></> : <Tag>Em pausa</Tag>}</p>
                <details className="mt-1">
                  <summary className="flex min-h-11 items-center font-semibold text-carbon">Editar ou {r.active ? "pausar" : "retomar"}</summary>
                  <div className="space-y-4 pt-2">
                    <ActionForm action={saveRecurringAction.bind(null, r.id)}>
                      <RecurringFields suppliers={suppliers} categories={names} defaults={{
                        supplierId: r.supplierId, categoryId: r.categoryId ?? "", description: r.description,
                        net: euros(r.netCents), vat: euros(r.vatCents), frequency: r.frequency, nextDate: r.nextDate, autoPaid: r.autoPaid,
                      }} />
                    </ActionForm>
                    <ActionForm action={toggleRecurringAction.bind(null, r.id, !r.active)} submit={r.active ? "Pausar" : "Retomar"} variant="secondary" done={null} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Sheet>

        <Sheet className="p-4 sm:p-6">
          <h2 className="mb-4 text-xl font-bold">Nova despesa recorrente</h2>
          <ActionForm action={saveRecurringAction.bind(null, null)} submit="Criar" done="Criada." reset>
            <RecurringFields suppliers={suppliers} categories={names} minDate={monthStart(today)} defaults={{ supplierId: "", categoryId: "", description: "", net: "", vat: "", frequency: "monthly", nextDate: today, autoPaid: false }} />
          </ActionForm>
        </Sheet>
      </div>
    </div>
  );
}

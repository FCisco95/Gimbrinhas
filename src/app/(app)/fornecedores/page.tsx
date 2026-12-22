import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHeader, Sheet } from "@/components/ui";
import { formatDate, todayInLisbon } from "@/domain/dates";
import { formatEuro } from "@/domain/money";
import { run } from "@/server/context";
import { listSuppliers } from "@/server/queries";

export const metadata: Metadata = { title: "Fornecedores" };

export default async function Page() {
  const list = await run((tx) => listSuppliers(tx, todayInLisbon()));
  return (
    <div className="max-w-3xl">
      <PageHeader title="Fornecedores">Gasto nos últimos 12 meses, com IVA.</PageHeader>
      <Sheet className="px-4 sm:px-6">
        {!list.length && <Empty title="Ainda não há fornecedores">Aparecem sozinhos quando juntas faturas.</Empty>}
        <ul className="divide-y divide-rule">
          {list.map((s) => (
            <li key={s.id}>
              <Link href={`/fornecedores/${s.id}`} className="flex justify-between gap-3 py-3 hover:text-carbon">
                <span className="min-w-0 break-words">
                  <strong>{s.name}</strong>
                  <span className="block text-sm text-ink-2">{s.last_date ? `Última fatura: ${formatDate(s.last_date)}` : "Sem faturas confirmadas"}</span>
                </span>
                <span className="shrink-0 text-right">
                  <strong>{formatEuro(s.spent_12m_cents)}</strong>
                  <span className="block text-sm text-ink-2">{s.owed_cents > 0 ? `Deves ${formatEuro(s.owed_cents)}` : s.owed_cents < 0 ? `Tens ${formatEuro(-s.owed_cents)} a favor` : "Nada em dívida"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}

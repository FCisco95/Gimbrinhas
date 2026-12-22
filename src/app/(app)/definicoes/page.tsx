import type { Metadata } from "next";
import Link from "next/link";
import { Field, Input, PageHeader, Sheet } from "@/components/ui";
import { run } from "@/server/context";
import { getOrg, listArticles, listCategories } from "@/server/catalog";
import { ActionForm } from "./action-form";
import { saveCategoryAction, saveRestaurant } from "./actions";
import { SignOut } from "./sign-out";

export const metadata: Metadata = { title: "Definições" };
const euros = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));

export default async function Page() {
  const { org, categories, articles, demo } = await run(async (tx, ctx) => ({
    org: await getOrg(tx), categories: await listCategories(tx), articles: await listArticles(tx), demo: ctx.demo,
  }));
  const domain = process.env.INBOX_DOMAIN?.trim();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Definições" />
      <div className="space-y-6">
        <Sheet className="p-4 sm:p-6">
          <h2 className="mb-4 text-xl font-bold">Restaurante</h2>
          <ActionForm action={saveRestaurant}>
            <Field label="Nome"><Input name="name" defaultValue={org.name} required autoComplete="organization" /></Field>
            <Field label="NIF" hint="Opcional."><Input name="nif" defaultValue={org.nif ?? ""} inputMode="numeric" maxLength={9} /></Field>
            <Field label="Avisar quando um preço sobe pelo menos (%)"><Input name="priceAlertPct" defaultValue={String(org.priceAlertPct).replace(".", ",")} inputMode="decimal" required /></Field>
          </ActionForm>
        </Sheet>

        <Sheet className="p-4 sm:p-6">
          <h2 className="text-xl font-bold">Faturas por email</h2>
          {domain ? (
            <>
              <p className="mt-2 text-ink-2">Reencaminha as faturas para este endereço. Não o partilhes em público.</p>
              <p className="mt-2 select-all break-all rounded-md bg-sunk px-3 py-2 font-semibold">{org.inboxToken}@{domain}</p>
            </>
          ) : <p className="mt-2 text-ink-2">O email de faturas ainda não está ligado. Por agora, usa Juntar fatura.</p>}
        </Sheet>

        <Sheet className="p-4 sm:p-6">
          <h2 className="text-xl font-bold">Categorias e orçamentos</h2>
          <p className="mb-2 mt-1 text-ink-2">O orçamento é por mês, com IVA. Vazio = sem limite.</p>
          <ul>
            {categories.map((c) => (
              <li key={c.id} className="border-b border-rule">
                <details>
                  <summary className="flex min-h-11 items-center justify-between gap-3 py-2">
                    <span className="min-w-0 break-words font-semibold">{c.name}</span>
                    <span className="shrink-0 text-sm text-ink-2">{c.monthlyBudgetCents === null ? "sem orçamento" : `${euros(c.monthlyBudgetCents)} € / mês`}</span>
                  </summary>
                  <ActionForm action={saveCategoryAction.bind(null, c.id)} className="pb-4">
                    <Field label="Nome"><Input name="name" defaultValue={c.name} required /></Field>
                    <Field label="Orçamento mensal (€)"><Input name="monthlyBudgetCents" defaultValue={euros(c.monthlyBudgetCents)} inputMode="decimal" /></Field>
                  </ActionForm>
                </details>
              </li>
            ))}
          </ul>
          <details className="mt-2">
            <summary className="flex min-h-11 items-center font-semibold text-carbon">Nova categoria</summary>
            <ActionForm action={saveCategoryAction.bind(null, null)} submit="Juntar" done="Categoria criada." reset className="pt-2">
              <Field label="Nome"><Input name="name" required /></Field>
              <Field label="Orçamento mensal (€)" hint="Opcional."><Input name="monthlyBudgetCents" inputMode="decimal" /></Field>
            </ActionForm>
          </details>
        </Sheet>

        <Sheet className="p-4 sm:p-6">
          <h2 className="text-xl font-bold">Artigos</h2>
          {articles.length ? (
            <details className="mt-1">
              <summary className="flex min-h-11 items-center font-semibold text-carbon">Ver os {articles.length} artigos</summary>
              <ul className="divide-y divide-rule">
                {articles.map((a) => (
                  <li key={a.id}><Link href={`/precos/${a.id}`} className="flex min-h-11 items-center justify-between gap-3 hover:text-carbon"><span className="min-w-0 break-words">{a.name}</span><span className="text-sm text-ink-2">{a.baseUnit}</span></Link></li>
                ))}
              </ul>
            </details>
          ) : <p className="mt-2 text-ink-2">Os artigos aparecem quando confirmares faturas com linhas.</p>}
        </Sheet>

        {!demo && <SignOut />}
      </div>
    </div>
  );
}

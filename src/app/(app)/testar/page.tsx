import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { getCtx } from "@/server/context";
import { GuidedTest } from "./guided-test";

export const metadata: Metadata = { title: "Testar a app", description: "Cinco tarefas curtas e as tuas faturas. Demora cerca de 10 minutos." };

export default async function TestPage() {
  if (!(await getCtx()).demo) notFound();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Ajuda-nos a testar">Três passos, cerca de 10 minutos. Podes parar e voltar mais tarde.</PageHeader>
      <GuidedTest />
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { emptyForm } from "@/components/invoice/logic";
import { ReviewForm } from "@/components/invoice/review-form";
import { buttonClass, PageHeader } from "@/components/ui";
import { todayInLisbon } from "@/domain/dates";
import { run } from "@/server/context";
import { formOptions } from "../data";

export const metadata: Metadata = { title: "Nova fatura" };

export default async function NewInvoicePage() {
  const options = await run((tx) => formOptions(tx));
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/faturas" className={buttonClass("quiet", "mb-2 !px-0")}>← Faturas</Link>
      <PageHeader title="Nova fatura" action={<Link href="/capturar" className={buttonClass("secondary")}>Tenho a fatura: fotografar</Link>}>Escreve os dados à mão.</PageHeader>
      <ReviewForm initial={emptyForm(todayInLisbon())} options={options} />
    </div>
  );
}

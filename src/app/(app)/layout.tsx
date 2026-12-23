import Link from "next/link";
import { organizations } from "@/db/schema";
import { isReadOnlyDemo } from "@/db/client";
import { GuidedBar } from "@/components/guided/bar";
import { Nav } from "@/components/nav";
import { todayInLisbon } from "@/domain/dates";
import { run } from "@/server/context";
import { listInvoices } from "@/server/queries";
import { generateRecurring } from "@/server/recurring";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { org, review, demo } = await run(async (tx, ctx) => {
    const today = todayInLisbon();
    await generateRecurring(tx, ctx.orgId, today); // sem cron: a despesa aparece na primeira visita do dia
    const [org] = await tx.select({ name: organizations.name }).from(organizations);
    return { org, review: (await listInvoices(tx, { state: "review", today })).length, demo: ctx.demo };
  });
  return (
    <div className="min-h-dvh lg:flex">
      <Nav org={org.name} reviewCount={review} />
      <div className="min-w-0 flex-1 pb-24 lg:pb-8">
        {demo && <GuidedBar><p className="bg-copy px-4 py-2 text-center text-sm font-medium text-[#3d2e00]">{isReadOnlyDemo() ? "Demonstração com dados inventados. Podes ver tudo; gravar está desligado." : "Demonstração com dados inventados. O que mudares aqui só tu vês e desaparece ao fim de algum tempo."} <Link href="/testar" className="font-bold underline">Fazer o teste</Link></p></GuidedBar>}
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}

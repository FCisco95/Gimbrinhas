"use client";

import { Camera, ChartLine, ChevronDown, FileDown, House, ReceiptText, Repeat, Settings, Truck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/cn";

// Sem prefetch: as páginas são todas dinâmicas e cada uma custaria um pedido por visita.
const LINKS = [
  { href: "/hoje", label: "Hoje", icon: House, mobile: true },
  { href: "/faturas", label: "Faturas", icon: ReceiptText, mobile: true },
  { href: "/precos", label: "Preços", icon: ChartLine, mobile: true },
  { href: "/fornecedores", label: "Fornecedores", icon: Truck, mobile: true },
  { href: "/recorrentes", label: "Recorrentes", icon: Repeat },
  { href: "/exportar", label: "Contabilista", icon: FileDown },
  { href: "/definicoes", label: "Definições", icon: Settings },
];

export function Nav({ org, reviewCount }: { org: string; reviewCount: number }) {
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(`${href}/`);
  const badge = (href: string) => href === "/faturas" && reviewCount > 0 && (
    <span className="rounded bg-copy px-1.5 text-sm font-bold text-[#3d2e00]"><span className="sr-only">por rever: </span>{reviewCount}</span>
  );
  return (
    <>
      <nav aria-label="Principal" className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col overflow-y-auto bg-house p-4 text-cream lg:flex [&_:focus-visible]:outline-cream">
        <Logo className="mx-3 mt-2 h-[4.25rem] self-start" />
        <p className="mb-5 mt-3 truncate px-3 text-sm text-cream-dim">{org}</p>
        <Link prefetch={false} href="/capturar" className="mb-5 flex min-h-12 items-center justify-center gap-2 rounded-full bg-cream font-semibold text-[#1b3c1d] hover:bg-white"><Camera size={20} aria-hidden />Juntar fatura</Link>
        <ul className="space-y-0.5">
          {LINKS.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link prefetch={false} href={href} aria-current={active(href) ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-md px-3 font-medium", active(href) ? "bg-cream/15 text-cream" : "text-cream-dim hover:bg-cream/10 hover:text-cream")}>
                <Icon size={19} aria-hidden /><span className="flex-1">{label}</span>{badge(href)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <header className="flex items-center justify-between stitched bg-house px-4 py-1.5 text-cream lg:hidden [&_summary:focus-visible]:outline-cream">
        <Logo className="h-12" />
        <details className="group relative">
          <summary className="flex min-h-11 list-none items-center gap-1 font-semibold text-cream">Mais<ChevronDown size={18} aria-hidden /></summary>
          <ul className="absolute right-0 z-30 mt-1 w-52 rounded-lg border border-rule bg-paper p-1 text-ink shadow-lg">
            {LINKS.filter((l) => !l.mobile).map(({ href, label, icon: Icon }) => (
              <li key={href}><Link prefetch={false} href={href} onClick={(e) => e.currentTarget.closest("details")?.removeAttribute("open")} className="flex min-h-11 items-center gap-3 rounded-md px-3 hover:bg-sunk"><Icon size={18} aria-hidden />{label}</Link></li>
            ))}
          </ul>
        </details>
      </header>

      <nav aria-label="Atalhos" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 items-end border-t border-rule bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden">
        {[...LINKS.slice(0, 2), null, ...LINKS.slice(2, 4)].map((l) => l ? (
          <Link prefetch={false} key={l.href} href={l.href} aria-current={active(l.href) ? "page" : undefined} className={cn("relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium tracking-tight", active(l.href) ? "text-brand" : "text-ink-2")}>
            <l.icon size={21} aria-hidden />{l.label}<span className="absolute right-2 top-1">{badge(l.href)}</span>
          </Link>
        ) : (
          <Link prefetch={false} key="capturar" href="/capturar" className="mx-auto -mt-4 mb-1 grid size-14 place-items-center rounded-full bg-brand text-brand-ink shadow-md"><Camera size={26} aria-hidden /><span className="sr-only">Juntar fatura</span></Link>
        ))}
      </nav>
    </>
  );
}

import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "quiet" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-carbon text-carbon-ink hover:brightness-110",
  secondary: "border border-rule bg-paper text-ink hover:border-carbon",
  quiet: "text-carbon hover:bg-carbon-soft",
  danger: "border border-alert text-alert hover:bg-alert-soft",
};
/** Classes de botão, também para <Link>. Alvo mínimo de 44 px. */
export const buttonClass = (variant: Variant = "primary", className?: string) =>
  cn("inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-[0.95rem] font-semibold transition disabled:opacity-50", variants[variant], className);
export const Button = ({ variant, className, type = "button", ...p }: ComponentProps<"button"> & { variant?: Variant }) =>
  <button type={type} className={buttonClass(variant, className)} {...p} />;

/** Folha de papel sobre a mesa. */
export const Sheet = ({ className, ...p }: ComponentProps<"section">) => <section className={cn("rounded-lg border border-rule bg-paper", className)} {...p} />;

export const PageHeader = ({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) => (
  <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
    <div className="min-w-0">
      <h1 className="title text-3xl sm:text-4xl">{title}</h1>
      {children && <div className="mt-1.5 max-w-[60ch] text-ink-2">{children}</div>}
    </div>
    {action}
  </header>
);

type Tone = "neutral" | "wait" | "alert" | "ok" | "info";
const tones: Record<Tone, string> = {
  neutral: "bg-sunk text-ink-2", wait: "bg-copy text-[#3d2e00]", alert: "bg-alert-soft text-alert", ok: "bg-ok-soft text-ok", info: "bg-carbon-soft text-carbon",
};
export const Tag = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => (
  <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-sm font-semibold", tones[tone])}>{children}</span>
);

/** Aviso dentro da página. "alert" é anunciado por leitores de ecrã. */
export const Notice = ({ tone = "wait", children, className }: { tone?: "wait" | "alert" | "ok" | "info"; children: ReactNode; className?: string }) => (
  <div role={tone === "alert" ? "alert" : "status"} className={cn("rounded-md px-4 py-3", { wait: "bg-copy-soft text-copy-ink", alert: "bg-alert-soft text-alert", ok: "bg-ok-soft text-ok", info: "bg-carbon-soft text-carbon" }[tone], className)}>{children}</div>
);

export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="px-6 py-12 text-center">
    <p className="text-lg font-semibold">{title}</p>
    {children && <p className="mx-auto mt-1 max-w-[46ch] text-ink-2">{children}</p>}
    {action && <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);

export const Field = ({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) => (
  <label className={cn("block", className)}>
    <span className="mb-1 block text-sm font-semibold">{label}</span>
    {children}
    {error ? <span className="mt-1 block text-sm text-alert">{error}</span> : hint && <span className="mt-1 block text-sm text-ink-2">{hint}</span>}
  </label>
);
/** text-base (16 px) evita que o iPhone faça zoom ao focar. */
export const inputClass = "block min-h-11 w-full rounded-md border border-rule bg-paper px-3 text-base text-ink placeholder:text-ink-2/70 focus:border-carbon";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(inputClass, className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cn(inputClass, className)} {...p} />;

import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh bg-house px-4 py-10">
      <main className="mx-auto flex w-full max-w-sm flex-col">
        <Logo className="mx-auto mb-8 h-24" />
        {children}
      </main>
    </div>
  );
}

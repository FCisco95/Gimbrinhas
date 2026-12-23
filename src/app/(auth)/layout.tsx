export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-8">
      <p className="title mb-4 text-center text-3xl text-carbon">Gimbrinhas</p>
      {children}
    </main>
  );
}

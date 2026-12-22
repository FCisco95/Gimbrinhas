import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Sheet } from "@/components/ui";
import { getDb, isDemo } from "@/db/client";
import { signupOpen } from "@/server/auth";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Criar conta" };

export default async function Page() {
  await connection();
  if (isDemo()) redirect("/hoje");
  const open = await signupOpen(await getDb());
  return (
    <Sheet className="space-y-4 p-6">
      <h1 className="title text-2xl">Criar conta</h1>
      {open ? <AuthForm mode="up" /> : <p className="text-ink-2">O registo está fechado. Pede acesso a quem gere a Comanda.</p>}
      <p className="text-center"><Link href="/entrar" className="inline-flex min-h-11 items-center font-semibold text-carbon">Já tenho conta</Link></p>
    </Sheet>
  );
}

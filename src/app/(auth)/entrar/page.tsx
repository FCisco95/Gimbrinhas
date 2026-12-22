import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Notice, Sheet } from "@/components/ui";
import { getDb, isDemo } from "@/db/client";
import { signupOpen } from "@/server/auth";
import { SignOut } from "../../(app)/definicoes/sign-out";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function Page({ searchParams }: PageProps<"/entrar">) {
  await connection();
  if (isDemo()) redirect("/hoje");
  const { erro } = await searchParams;
  const open = await signupOpen(await getDb());
  return (
    <Sheet className="space-y-4 p-6">
      <h1 className="title text-2xl">Entrar</h1>
      {erro === "sem-organizacao" && (
        <>
          <Notice tone="alert">Esta conta não tem restaurante associado. Sai e entra com outra conta.</Notice>
          <SignOut />
        </>
      )}
      <AuthForm mode="in" />
      {open && <p className="text-center"><Link href="/criar-conta" className="inline-flex min-h-11 items-center font-semibold text-carbon">Criar conta</Link></p>}
    </Sheet>
  );
}

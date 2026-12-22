import Link from "next/link";
import { buttonClass, Empty } from "@/components/ui";
import { isDemo } from "@/db/client";

export default function NotFound() {
  return (
    <Empty title="Não encontrei esta página" action={<Link href="/hoje" className={buttonClass()}>Voltar a Hoje</Link>}>
      {isDemo() ? "Na demonstração os dados vivem pouco tempo. Volta ao início e experimenta outra vez." : "Pode ter sido apagada, ou o endereço está errado."}
    </Empty>
  );
}

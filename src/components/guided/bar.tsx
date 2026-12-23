"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { answer, GUIDED_TASKS, type GuidedTask } from "@/domain/guided-test";
import { setGuided, useGuided } from "./store";

// A barra é amarela nos dois temas, por isso as cores são fixas e não as dos botões da app.
const solid = "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-md bg-[#3d2e00] px-4 font-semibold text-white";
const plain = "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-md px-3 font-semibold text-[#3d2e00] underline hover:bg-black/10";

/** A tarefa atual, sempre à vista. Sem teste a decorrer mostra o aviso normal da demonstração. */
export function GuidedBar({ children }: { children: ReactNode }) {
  const guided = useGuided();
  const path = usePathname();
  if (path === "/testar") return null;
  if (!guided || guided.current === null) return children;
  const task = GUIDED_TASKS[guided.current];
  return <Task key={task.id} task={task} index={guided.current} hinted={guided.hinted} />;
}

function Task({ task, index, hinted }: { task: GuidedTask; index: number; hinted: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);

  function finish(succeeded: boolean, reply = "") {
    const last = index === GUIDED_TASKS.length - 1;
    setGuided((s) => answer(s, succeeded, Date.now(), reply));
    if (last) router.push("/testar");
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    finish(true, String(new FormData(e.currentTarget).get("reply") ?? ""));
  }
  return (
    <section aria-label="Tarefa do teste" className="sticky top-0 z-10 border-b-2 border-dashed border-[#b79b25] bg-copy px-4 py-3 text-[#3d2e00] shadow-md">
      <div className="mx-auto max-w-6xl sm:px-2">
        <div role="status">
          <p className="flex justify-between gap-3 text-sm font-semibold"><span>Tarefa {index + 1} de {GUIDED_TASKS.length}</span><Link href="/testar" className="-my-3 inline-flex min-h-11 items-center underline">Parar</Link></p>
          <p className="text-lg font-bold leading-snug">{task.title}</p>
          {hinted && !asking && <p className="mt-1">{task.hint}</p>}
        </div>
        {asking ? (
          <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2">
            <label className="min-w-40 flex-1">
              <span className="block text-sm font-semibold">{task.ask}</span>
              <input name="reply" autoFocus required maxLength={200} autoComplete="off" enterKeyHint="next" className="min-h-11 w-full rounded-md border border-[#8a7010] bg-white px-3 text-base text-[#141c33]" />
            </label>
            <button className={solid}>Seguinte</button>
            <button type="button" className={plain} onClick={() => setAsking(false)}>Voltar</button>
          </form>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={solid} onClick={() => (task.ask ? setAsking(true) : finish(true))}>{task.ask ? "Já sei" : "Encontrei"}</button>
            {hinted
              ? <button type="button" className={plain} onClick={() => finish(false)}>Não consigo</button>
              : <button type="button" className={plain} onClick={() => setGuided((s) => ({ ...s, hinted: true }))}>Preciso de ajuda</button>}
          </div>
        )}
      </div>
    </section>
  );
}

/*
 * Teste guiado da demonstração: tarefas curtas para quem nunca viu a app, uma de cada vez.
 * As tarefas dizem o que se quer saber, nunca onde carregar: é isso que se está a testar.
 */

export type Outcome = "ok" | "hint" | "fail";
export type TaskResult = { outcome: Outcome; seconds: number; reply?: string };
/** `ask`: a resposta que se pede no fim, para quem recebe o resultado saber se está certa. */
export type GuidedTask = { id: string; title: string; hint: string; ask?: string };

export const GUIDED_TASKS: readonly GuidedTask[] = [
  { id: "vencidas", title: "Há faturas que já deviam estar pagas? Descobre de que fornecedores são.", ask: "De que fornecedores?", hint: "Abre Hoje e procura \u201cA pagar\u201d." },
  { id: "subida", title: "Que carne subiu de preço, e para quanto?", ask: "Que carne, e a que preço está agora?", hint: "Abre Hoje e procura \u201cpreços subiram\u201d." },
  { id: "fornecedor", title: "Quanto deves à Horta do Vale?", ask: "Quanto?", hint: "Abre Fornecedores, em baixo." },
  { id: "juntar", title: "Chegou uma fatura da mercearia. Junta-a e vê se o total bate certo com o papel.", ask: "Qual é o total?", hint: "Carrega no botão da câmara e experimenta a fatura do azeite. Não precisas de confirmar." },
  { id: "contabilista", title: "O contabilista pediu as faturas do mês passado. Encontra o ficheiro para lhe mandar.", hint: "Abre Contabilista. No telemóvel está em \u201cMais\u201d, em cima." },
];

export type InvoiceCheck = "right" | "wrong" | "unread";
export type GuidedState = {
  /** Índice da tarefa atual; null quando não há teste a decorrer. */
  current: number | null;
  startedAt: number;
  hinted: boolean;
  results: Record<string, TaskResult>;
  invoices: Record<InvoiceCheck, number>;
  note: string;
};
export const EMPTY_GUIDED: GuidedState = { current: null, startedAt: 0, hinted: false, results: {}, invoices: { right: 0, wrong: 0, unread: 0 }, note: "" };

/** Regista a tarefa atual e passa à seguinte que ainda não tem resposta. */
export function answer(s: GuidedState, succeeded: boolean, now: number, reply = ""): GuidedState {
  if (s.current === null) return s;
  const outcome: Outcome = !succeeded ? "fail" : s.hinted ? "hint" : "ok";
  const results = { ...s.results, [GUIDED_TASKS[s.current].id]: { outcome, seconds: Math.max(0, Math.round((now - s.startedAt) / 1000)), ...(reply.trim() && { reply: reply.trim().slice(0, 200) }) } };
  return { ...s, results, ...nextTask(results), startedAt: now, hinted: false };
}
export function nextTask(results: GuidedState["results"]): Pick<GuidedState, "current"> {
  const i = GUIDED_TASKS.findIndex((t) => !(t.id in results));
  return { current: i === -1 ? null : i };
}

const OUTCOME_TEXT: Record<Outcome, string> = { ok: "consegui", hint: "consegui com dica", fail: "NÃO consegui" };
const time = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);

/** O resumo que se manda por mensagem. Só contagens: nada do que está nas faturas. */
export function guidedReport(s: GuidedState): string {
  const tasks = GUIDED_TASKS.map((t, i) => {
    const r = s.results[t.id];
    return `${i + 1}. ${t.title}\n   ${r ? `${OUTCOME_TEXT[r.outcome]}, ${time(r.seconds)}${r.reply ? `. Resposta: ${r.reply}` : ""}` : "por fazer"}`;
  });
  const { right, wrong, unread } = s.invoices;
  const total = right + wrong + unread;
  const invoices = total ? `As minhas faturas: ${total}. Certas: ${right}. Com erros: ${wrong}. Sem leitura: ${unread}.` : "As minhas faturas: ainda não testei.";
  return ["Teste da app Gimbrinhas", "", ...tasks, "", invoices, ...(s.note.trim() ? ["", `O que me faz falta: ${s.note.trim()}`] : [])].join("\n");
}

/** O que vem do armazenamento do browser pode ser de uma versão antiga ou estar estragado. */
export function readGuided(raw: string | null): GuidedState {
  try {
    const v = JSON.parse(raw ?? "") as Partial<GuidedState>;
    const results: GuidedState["results"] = {};
    for (const t of GUIDED_TASKS) {
      const r = v.results?.[t.id];
      if (r && r.outcome in OUTCOME_TEXT && Number.isFinite(r.seconds)) results[t.id] = { outcome: r.outcome, seconds: r.seconds, ...(typeof r.reply === "string" && { reply: r.reply.slice(0, 200) }) };
    }
    const count = (k: InvoiceCheck) => (Number.isInteger(v.invoices?.[k]) ? Math.max(0, v.invoices![k]) : 0);
    const running = typeof v.current === "number" && v.current in GUIDED_TASKS;
    return {
      current: running ? v.current! : null, startedAt: Number(v.startedAt) || 0, hinted: v.hinted === true, results,
      invoices: { right: count("right"), wrong: count("wrong"), unread: count("unread") }, note: typeof v.note === "string" ? v.note.slice(0, 1000) : "",
    };
  } catch {
    return EMPTY_GUIDED;
  }
}

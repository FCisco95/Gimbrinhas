import { describe, expect, it } from "vitest";
import { answer, EMPTY_GUIDED, GUIDED_TASKS, guidedReport, readGuided, type GuidedState } from "@/domain/guided-test";

const started: GuidedState = { ...EMPTY_GUIDED, current: 0, startedAt: 1000 };

describe("teste guiado", () => {
  it("percorre as tarefas, regista ajuda e tempo, e acaba", () => {
    let s = answer(started, true, 13_400, " Peixe ");
    expect(guidedReport(s)).toContain("Resposta: Peixe");
    expect(s).toMatchObject({ current: 1, hinted: false, startedAt: 13_400, results: { vencidas: { outcome: "ok", seconds: 12 } } });
    s = answer({ ...s, hinted: true }, true, 14_400);
    expect(s.results.subida.outcome).toBe("hint");
    for (let i = 2; i < GUIDED_TASKS.length; i++) s = answer(s, false, 20_000);
    expect(s.current).toBeNull();
    expect(answer(s, true, 1)).toBe(s);
  });
  it("o resumo diz o que falta e conta as faturas", () => {
    const text = guidedReport({ ...answer(started, true, 76_000), invoices: { right: 3, wrong: 1, unread: 2 }, note: " Rápido " });
    expect(text).toContain("consegui, 1 min 15 s");
    expect(text).toContain("por fazer");
    expect(text).toContain("faturas: 6. Certas: 3. Com erros: 1. Sem leitura: 2.");
    expect(text).toContain("O que me faz falta: Rápido");
  });
  it("aguenta armazenamento vazio, estragado ou de outra versão", () => {
    for (const raw of [null, "", "{", "null", "[]", '{"current":99,"results":{"x":1,"subida":{"outcome":"?"}},"invoices":{"right":-2}}']) expect(readGuided(raw)).toEqual(EMPTY_GUIDED);
    const s = { ...answer(started, true, 5000), note: "x" };
    expect(readGuided(JSON.stringify(s))).toEqual(s);
  });
});

/** Chave de comparação: sem acentos, maiúsculas, pontuação nem espaços a mais. */
export const normalizeKey = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Nº de documento sem espaços nem separadores: "FT 2026/123" e "ft2026-123" são o mesmo. */
export const normalizeDocNumber = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, "") || null;

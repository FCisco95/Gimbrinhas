const eur = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", useGrouping: "always" });
const eur3 = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 3, useGrouping: "always" });
const pct = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" });

export const formatEuro = (cents: number) => eur.format(cents / 100);
/** Preço unitário: ao cêntimo a partir de 1 €; abaixo disso 3 casas, onde a diferença conta. */
export const formatUnitPrice = (euros: number) => (Math.abs(euros) >= 1 ? eur : eur3).format(euros);
/** Variação em %, com sinal: "+4,2%". */
export const formatPct = (value: number) => `${pct.format(value)}%`;

/**
 * Lê um número escrito à portuguesa ou como vem do QR: "1.234,56", "1234.56", "12,5".
 * Com um só separador seguido de exatamente 3 dígitos ("1.234") o ponto é de milhares.
 */
export function parseDecimal(input: string): number | null {
  let s = input.replace(/[€\s\u00a0\u202f]/g, "");
  if (!/^-?\d[\d.,]*$/.test(s)) return null;
  if (s.includes(",")) {
    if (s.indexOf(",") !== s.lastIndexOf(",") || s.lastIndexOf(".") > s.indexOf(",")) return null;
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export function parseEuroToCents(input: string): number | null {
  const n = parseDecimal(input);
  return n === null ? null : toCents(n);
}
/** Arredonda ao cêntimo sem o erro binário de 1.005 * 100. */
export const toCents = (euros: number) => Math.sign(euros) * Math.round(Number((Math.abs(euros) * 100).toPrecision(12)));

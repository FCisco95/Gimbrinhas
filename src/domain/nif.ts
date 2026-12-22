/** Valida o dígito de controlo de um NIF português. Não garante que o contribuinte exista. */
export function isValidNif(nif: string): boolean {
  if (!/^[1-35-9]\d{8}$/.test(nif)) return false;
  const sum = [...nif.slice(0, 8)].reduce((acc, d, i) => acc + Number(d) * (9 - i), 0);
  const check = 11 - (sum % 11);
  return Number(nif[8]) === (check >= 10 ? 0 : check);
}

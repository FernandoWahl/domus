// Finais do cartão (credit_cards.last_4_digits é text[] — físico, virtual,
// adicional...). Aceita string solta por segurança (dado antigo/cache).
export type CardDigits = string[] | string | null | undefined;

export const cardDigitsList = (digits: CardDigits): string[] =>
  (Array.isArray(digits) ? digits : digits ? [digits] : []).map((d) => String(d).trim()).filter(Boolean);

// "1234 / 5678" — vazio quando o cartão não tem final cadastrado.
export const formatCardDigits = (digits: CardDigits): string => cardDigitsList(digits).join(' / ');

// " •••• 1234 / 5678" pra colar depois do nome do cartão.
export const cardDigitsSuffix = (digits: CardDigits): string => {
  const text = formatCardDigits(digits);
  return text ? ` •••• ${text}` : '';
};

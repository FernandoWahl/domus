// Utilitários de texto sem regex de backtracking não linear (Sonar S8786).
// Mesma lógica de supabase/functions/_shared/text-utils.ts; o worker é um
// pacote à parte, por isso a cópia.

// Igual a text.replace(/<[^>]+>/g, replacement), em uma passada.
export function stripTags(text: string, replacement = ""): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("<", i);
    if (open === -1) break;
    const close = text.indexOf(">", open + 1);
    if (close === -1) break;
    if (close === open + 1) {
      out += text.slice(i, open + 1);
      i = open + 1;
      continue;
    }
    out += text.slice(i, open) + replacement;
    i = close + 1;
  }
  return out + text.slice(i);
}

// Tira do fim qualquer caractere de `chars`.
export function trimEndChars(text: string, chars: string): string {
  let end = text.length;
  while (end > 0 && chars.includes(text[end - 1])) end--;
  return text.slice(0, end);
}

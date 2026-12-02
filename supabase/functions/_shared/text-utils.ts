// Utilitários de texto sem regex. Regex como /\/+$/ ou /<[^>]+>/g têm
// backtracking não linear (Sonar S8786): num texto grande e "maldoso" o tempo
// cresce ao quadrado. Estas funções fazem o mesmo trabalho em uma passada.
// O app web também usa este arquivo (sem Deno nem navegador aqui).

const isWhitespace = (ch: string) => /\s/.test(ch)

// Tira do fim os caracteres (code points, então emoji conta como um) para os
// quais `remove` devolve true.
export function trimEndWhile(text: string, remove: (ch: string) => boolean): string {
  const chars = Array.from(text)
  let end = chars.length
  while (end > 0 && remove(chars[end - 1])) end--
  return end === chars.length ? text : chars.slice(0, end).join('')
}

export function trimStartWhile(text: string, remove: (ch: string) => boolean): string {
  const chars = Array.from(text)
  let start = 0
  while (start < chars.length && remove(chars[start])) start++
  return start === 0 ? text : chars.slice(start).join('')
}

// Tira das pontas qualquer caractere de `chars` (e espaços, com whitespace).
export function trimChars(text: string, chars: string, opts: { whitespace?: boolean } = {}): string {
  const remove = (ch: string) => chars.includes(ch) || (!!opts.whitespace && isWhitespace(ch))
  return trimStartWhile(trimEndWhile(text, remove), remove)
}

export function trimEndChars(text: string, chars: string, opts: { whitespace?: boolean } = {}): string {
  return trimEndWhile(text, (ch) => chars.includes(ch) || (!!opts.whitespace && isWhitespace(ch)))
}

// Igual a text.replace(/<[^>]+>/g, replacement): cada "<...>" com pelo menos um
// caractere dentro vira `replacement`; "<>" e "<" sem ">" ficam como estão.
export function stripTags(text: string, replacement = ''): string {
  let out = ''
  let i = 0
  while (i < text.length) {
    const open = text.indexOf('<', i)
    if (open === -1) break
    const close = text.indexOf('>', open + 1)
    if (close === -1) break
    if (close === open + 1) {
      out += text.slice(i, open + 1)
      i = open + 1
      continue
    }
    out += text.slice(i, open) + replacement
    i = close + 1
  }
  return out + text.slice(i)
}

// "1234567" → "1.234.567" (só dígitos, sem sinal).
export function groupThousands(digits: string, separator = '.'): string {
  let out = ''
  for (let i = digits.length; i > 0; i -= 3) {
    const chunk = digits.slice(Math.max(0, i - 3), i)
    out = out ? `${chunk}${separator}${out}` : chunk
  }
  return out
}

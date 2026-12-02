import type { ExtractedCode, Service } from "./types";
import { trimEndChars } from "./text";

// Domínios conhecidos de remetente por serviço — ajustar/expandir conforme
// aparecerem remetentes reais (nem sempre bate com o domínio do produto).
const SERVICE_DOMAINS: Record<Service, string[]> = {
  netflix: ["netflix.com"],
  disney: ["disneyplus.com", "disney.com"],
  prime: ["primevideo.com", "amazon.com", "amazon.com.br"],
  hbomax: ["hbomax.com", "max.com"],
};

export function identifyService(fromAddress: string): Service | null {
  const lower = fromAddress.toLowerCase();
  for (const [service, domains] of Object.entries(SERVICE_DOMAINS) as [Service, string[]][]) {
    if (domains.some((domain) => lower.includes(domain))) return service;
  }
  return null;
}

// Forward manual (Gmail "Encaminhar") reescreve o From pro endereço de quem
// encaminhou — o remetente original só sobrevive como texto dentro do corpo,
// no bloco "---------- Forwarded message ---------" / "De:"/"From:". Usado só
// como fallback quando o From direto não bate com nenhum domínio conhecido.
const FORWARDED_SENDER_REGEX = /^(?:De|From):(?:[^\n<]*<([^<>\s@]+@[^<>\s]+)>|\s*([^\s<>@]+@[^\s<>]+))/im;

export function extractForwardedSender(text: string): string | null {
  const match = text.match(FORWARDED_SENDER_REGEX);
  if (!match) return null;
  return match[1] ?? match[2] ?? null;
}

// Mesmo bloco de forward carrega metadado (Data: com ano de 4 dígitos, etc.)
// que engana o GENERIC_DIGIT_REGEX do extractCode — removido antes de extrair
// código. Não afeta email direto (sem esse bloco, replace vira no-op).
// Equivale a trocar /-{2,}\s*(?:Forwarded message|Mensagem encaminhada)\s*-{2,}
// [\s\S]*?(?:\n[ \t]*\n|$)/i por "\n", sem regex (aquela tinha backtracking
// quadrático): acha o marcador entre traços e corta até a primeira linha em branco.
const FORWARD_MARKERS = ["forwarded message", "mensagem encaminhada"];
const isSpace = (ch: string | undefined) => ch !== undefined && /\s/.test(ch);

function forwardedBlockAt(text: string, at: number, marker: string): { start: number; end: number } | null {
  let before = at;
  while (isSpace(text[before - 1])) before--;
  let start = before;
  while (text[start - 1] === "-") start--;
  if (before - start < 2) return null;

  let after = at + marker.length;
  while (isSpace(text[after])) after++;
  let dashesEnd = after;
  while (text[dashesEnd] === "-") dashesEnd++;
  if (dashesEnd - after < 2) return null;

  let end = text.length;
  for (let nl = text.indexOf("\n", dashesEnd); nl !== -1; nl = text.indexOf("\n", nl + 1)) {
    let k = nl + 1;
    while (text[k] === " " || text[k] === "\t") k++;
    if (text[k] === "\n") {
      end = k + 1;
      break;
    }
  }
  return { start, end };
}

export function stripForwardedHeaderBlock(text: string): string {
  const lower = text.toLowerCase();
  const hits = FORWARD_MARKERS.flatMap((marker) => {
    const found: Array<{ at: number; marker: string }> = [];
    for (let at = lower.indexOf(marker); at !== -1; at = lower.indexOf(marker, at + 1)) found.push({ at, marker });
    return found;
  }).sort((a, b) => a.at - b.at);
  for (const { at, marker } of hits) {
    const block = forwardedBlockAt(text, at, marker);
    if (block) return text.slice(0, block.start) + "\n" + text.slice(block.end);
  }
  return text;
}

// Regex "com contexto" primeiro (mais preciso), cai pro genérico se não achar.
const HINTED_CODE_REGEX = /(?:c[oó]digo|code|pin|senha)[^0-9]{0,20}(\d{3,8})/i;
const GENERIC_DIGIT_REGEX = /\b(\d{4,8})\b/;
const LINK_REGEX = /https?:\/\/\S+/i;
const LINK_REGEX_GLOBAL = /https?:\/\/\S+/gi;
// Texto puro às vezes representa o <a> original como "[https://...]" (ESP
// convertendo HTML pra texto) — \S+ é guloso e engole o "]" de fechamento
// junto com a URL. Mesma coisa pode sobrar ")" / "." / "," de pontuação ao
// redor do link no corpo do email. Tira do final antes de devolver.
const TRAILING_PUNCTUATION = "])>,.;:'\"";

function stripTrailingPunctuation(url: string): string {
  return trimEndChars(url, TRAILING_PUNCTUATION);
}

export function extractCode(subject: string, text: string): ExtractedCode | null {
  const haystack = `${subject}\n${text}`;

  const hinted = haystack.match(HINTED_CODE_REGEX);
  if (hinted) return { code: hinted[1], type: "code" };

  // Sem isso, um número dentro de query string de link (ex:
  // support.google.com/mail/bin/answer.py?answer=184973, do rodapé padrão
  // de email de confirmação do Gmail) é confundido com o código — tira todo
  // link ANTES de procurar dígito solto. O link em si continua disponível
  // pro fallback abaixo (busca no texto original, sem o replace).
  const withoutLinks = haystack.replace(LINK_REGEX_GLOBAL, " ");
  const generic = withoutLinks.match(GENERIC_DIGIT_REGEX);
  if (generic) return { code: generic[1], type: "code" };

  const link = haystack.match(LINK_REGEX);
  if (link) return { code: stripTrailingPunctuation(link[0]), type: "link" };

  return null;
}

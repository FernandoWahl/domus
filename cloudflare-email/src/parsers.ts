import type { ExtractedCode, Service } from "./types";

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
const FORWARDED_SENDER_REGEX = /^(?:De|From):\s*(?:.*<([^<>\s]+@[^<>\s]+)>|([^\s<>]+@[^\s<>]+))/im;

export function extractForwardedSender(text: string): string | null {
  const match = text.match(FORWARDED_SENDER_REGEX);
  if (!match) return null;
  return match[1] ?? match[2] ?? null;
}

// Mesmo bloco de forward carrega metadado (Data: com ano de 4 dígitos, etc.)
// que engana o GENERIC_DIGIT_REGEX do extractCode — removido antes de extrair
// código. Não afeta email direto (sem esse bloco, replace vira no-op).
const FORWARDED_HEADER_BLOCK_REGEX =
  /-{2,}\s*(?:Forwarded message|Mensagem encaminhada)\s*-{2,}[\s\S]*?(?:\n[ \t]*\n|$)/i;

export function stripForwardedHeaderBlock(text: string): string {
  return text.replace(FORWARDED_HEADER_BLOCK_REGEX, "\n");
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
const TRAILING_PUNCTUATION_REGEX = /[\]\)>,.;:'"]+$/;

function stripTrailingPunctuation(url: string): string {
  return url.replace(TRAILING_PUNCTUATION_REGEX, "");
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

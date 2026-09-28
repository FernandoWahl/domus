import { chatWithRoute, aiMessageContent, openRouterRoute } from './ai-client.ts'
import { getWorkspaceOpenRouterKey } from './openrouter.ts'

// Transcrição de áudio do Telegram (mensagem de voz) pelo OpenRouter, com a
// chave de IA do próprio espaço. Sempre OpenRouter — mesmo quando o espaço
// usa 9Router, que pode não ter modelo de áudio.
//
// Modelo (comparado em set/2026 com o mesmo áudio): gemini-3.5-flash-lite
// transcreveu certo, em ~2 s, a US$ 0,30/M tokens de áudio (~32 tokens/s →
// áudio de 40 s ≈ US$ 0,0005). Reserva: gemini-3.1-flash-lite (mesmo
// resultado). Descartados: gemini-2.5-flash-lite (expira em 20/10/2026),
// xiaomi mimo (errou e falhou), qwen omni (mais lento, sem ganho), meta muse
// (exige verificação), :free (limite diário baixo). Ao trocar, conferir
// expiration_date em https://openrouter.ai/api/v1/models.

export const TRANSCRIPTION_MODELS = ['google/gemini-3.5-flash-lite', 'google/gemini-3.1-flash-lite']
export const MAX_VOICE_SECONDS = 40
const NO_SPEECH = '[SEM_FALA]'

// Formato pro input_audio do OpenRouter a partir do mime do Telegram (voz é
// sempre audio/ogg com Opus). null = formato não suportado.
export function audioFormatFromMime(mime: string | null | undefined): string | null {
  const m = (mime ?? '').toLowerCase().split(';')[0].trim()
  const map: Record<string, string> = {
    'audio/ogg': 'ogg', 'audio/opus': 'ogg', 'audio/oga': 'ogg',
    'audio/mpeg': 'mp3', 'audio/mp3': 'mp3',
    'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac',
    'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav',
    'audio/flac': 'flac', 'audio/x-flac': 'flac',
  }
  return map[m] ?? null
}

export function buildTranscriptionBody(base64: string, format: string) {
  return {
    messages: [{
      role: 'user',
      content: [
        {
          type: 'text',
          text: [
            'Transcreva exatamente a fala deste áudio, em português do Brasil.',
            'Responda SÓ com a transcrição: sem aspas, sem comentários, sem "Transcrição:".',
            'Escreva valores em dinheiro como números ("20 reais", "42,90").',
            `Se não houver fala compreensível, responda apenas ${NO_SPEECH}.`,
          ].join('\n'),
        },
        { type: 'input_audio', input_audio: { data: base64, format } },
      ],
    }],
    temperature: 0,
    max_tokens: 400,
  }
}

// Limpa o que o modelo devolveu; '' = sem fala aproveitável.
export function cleanTranscript(raw: string | null | undefined): string {
  let text = (raw ?? '').trim()
  if (!text || text.includes(NO_SPEECH)) return ''
  text = text.replace(/^(transcri[çc][aã]o|transcript)\s*:\s*/i, '')
  text = text.replace(/^["'“”«»]+|["'“”«»]+$/g, '')
  return text.replace(/\s+/g, ' ').trim()
}

export type TranscriptionResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'not_configured' | 'failed' | 'empty' }

export async function transcribeAudio(workspaceId: string, base64: string, format: string): Promise<TranscriptionResult> {
  const apiKey = await getWorkspaceOpenRouterKey(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', workspaceId)
  if (!apiKey) return { ok: false, reason: 'not_configured' }

  const result = await chatWithRoute(workspaceId, openRouterRoute(apiKey, TRANSCRIPTION_MODELS), buildTranscriptionBody(base64, format), {
    source: 'telegram-voice',
    title: 'Domus Transcrição de Áudio',
    timeoutMs: 45_000,
  })
  if (!result.ok) return { ok: false, reason: 'failed' }
  const text = cleanTranscript(aiMessageContent(result.data))
  return text ? { ok: true, text } : { ok: false, reason: 'empty' }
}

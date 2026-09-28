// Rodar: deno test supabase/functions/_shared/audio-transcription.test.ts

import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { audioFormatFromMime, buildTranscriptionBody, cleanTranscript, TRANSCRIPTION_MODELS } from './audio-transcription.ts'

Deno.test('audioFormatFromMime: voz do Telegram é ogg; outros formatos comuns; desconhecido = null', () => {
  assertEquals(audioFormatFromMime('audio/ogg'), 'ogg')
  assertEquals(audioFormatFromMime('audio/ogg; codecs=opus'), 'ogg')
  assertEquals(audioFormatFromMime('audio/mpeg'), 'mp3')
  assertEquals(audioFormatFromMime('audio/x-m4a'), 'm4a')
  assertEquals(audioFormatFromMime('AUDIO/WAV'), 'wav')
  assertEquals(audioFormatFromMime('video/mp4'), null)
  assertEquals(audioFormatFromMime(null), null)
})

Deno.test('buildTranscriptionBody: texto + input_audio base64 com formato', () => {
  const body = buildTranscriptionBody('QUJD', 'ogg')
  const content = body.messages[0].content as { type: string; input_audio?: { data: string; format: string } }[]
  assertEquals(content[1], { type: 'input_audio', input_audio: { data: 'QUJD', format: 'ogg' } })
  assertEquals(body.temperature, 0)
  assertEquals(TRANSCRIPTION_MODELS[0], 'google/gemini-3.5-flash-lite')
})

Deno.test('cleanTranscript: tira aspas, rótulo e espaços; sem fala = vazio', () => {
  assertEquals(cleanTranscript('  "Gastei 20 reais no mercado."  '), 'Gastei 20 reais no mercado.')
  assertEquals(cleanTranscript('Transcrição: gastei   20 reais'), 'gastei 20 reais')
  assertEquals(cleanTranscript('[SEM_FALA]'), '')
  assertEquals(cleanTranscript(''), '')
  assertEquals(cleanTranscript(null), '')
})

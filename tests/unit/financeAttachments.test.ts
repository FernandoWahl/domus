// Rodar: deno test tests/unit/financeAttachments.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import {
  ATTACHMENT_MAX_BYTES, attachmentKindLabel, buildAttachmentPath, defaultAttachmentKind, formatFileSize,
  isPdfAttachment, ownerId, resolveAttachmentMime, sanitizeFileName, validateAttachmentFile,
} from '../../src/utils/financeAttachments.ts'

const WS = '11111111-1111-1111-1111-111111111111'
const PAY = '22222222-2222-2222-2222-222222222222'
const RV = '33333333-3333-3333-3333-333333333333'

Deno.test('validação: PDF e imagem dentro do limite passam', () => {
  assertEquals(validateAttachmentFile({ name: 'nf.pdf', size: 1000, type: 'application/pdf' }), null)
  assertEquals(validateAttachmentFile({ name: 'foto.jpg', size: 1000, type: 'image/jpeg' }), null)
  assertEquals(validateAttachmentFile({ name: 'foto.png', size: ATTACHMENT_MAX_BYTES, type: 'image/png' }), null)
})

Deno.test('validação: vazio, grande demais e tipo errado são recusados', () => {
  assertEquals(validateAttachmentFile({ name: 'nf.pdf', size: 0, type: 'application/pdf' }), 'Arquivo vazio.')
  assertEquals(validateAttachmentFile({ name: 'nf.pdf', size: ATTACHMENT_MAX_BYTES + 1, type: 'application/pdf' }), 'Arquivo maior que 10 MB.')
  assertEquals(validateAttachmentFile({ name: 'planilha.xlsx', size: 10, type: 'application/vnd.ms-excel' }), 'Envie PDF ou imagem (JPG, PNG, WEBP, HEIC).')
  assertEquals(validateAttachmentFile({ name: 'sem-extensao', size: 10, type: '' }), 'Envie PDF ou imagem (JPG, PNG, WEBP, HEIC).')
})

Deno.test('tipo vazio do navegador (HEIC no celular) é deduzido pela extensão', () => {
  assertEquals(resolveAttachmentMime({ name: 'IMG_0001.HEIC', type: '' }), 'image/heic')
  assertEquals(resolveAttachmentMime({ name: 'nota.PDF', type: '' }), 'application/pdf')
  assertEquals(resolveAttachmentMime({ name: 'x.jpg', type: 'image/jpg' }), 'image/jpeg')
  assertEquals(validateAttachmentFile({ name: 'IMG_0001.HEIC', size: 10, type: '' }), null)
})

Deno.test('nome do arquivo: sem acento, espaço e barra; mantém extensão', () => {
  assertEquals(sanitizeFileName('Nota Fiscal Psicóloga (Outubro).PDF'), 'Nota-Fiscal-Psicologa-Outubro.pdf')
  assertEquals(sanitizeFileName('../../etc/passwd'), 'passwd')
  assertEquals(sanitizeFileName('C:\\Docs\\NF 01.pdf'), 'NF-01.pdf')
  assertEquals(sanitizeFileName('   '), 'arquivo')
  assertEquals(sanitizeFileName('.pdf'), 'pdf')
  assertEquals(sanitizeFileName('a'.repeat(200) + '.pdf').length, 84)
})

Deno.test('path: workspace no 1º segmento (RLS do bucket) e dono no 2º', () => {
  assertEquals(buildAttachmentPath(WS, { payableId: PAY }, 'nf.pdf', 'u1'), `${WS}/${PAY}/u1-nf.pdf`)
  assertEquals(buildAttachmentPath(WS, { payableId: PAY, payableItemId: 'item' }, 'nf.pdf', 'u1'), `${WS}/${PAY}/u1-nf.pdf`)
  assertEquals(buildAttachmentPath(WS, { receivableId: RV }, 'protocolo.png', 'u2'), `${WS}/${RV}/u2-protocolo.png`)
  assertEquals(ownerId({ receivableId: RV }), RV)
})

Deno.test('tipo sugerido e rótulos', () => {
  assertEquals(defaultAttachmentKind({ payableId: PAY }), 'invoice')
  assertEquals(defaultAttachmentKind({ receivableId: RV }), 'protocol')
  assertEquals(attachmentKindLabel('invoice'), 'Nota fiscal')
  assertEquals(attachmentKindLabel('desconhecido'), 'Outro')
})

Deno.test('tamanho legível e detecção de PDF', () => {
  assertEquals(formatFileSize(null), '')
  assertEquals(formatFileSize(500), '500 B')
  assertEquals(formatFileSize(2048), '2 KB')
  assertEquals(formatFileSize(1.5 * 1024 * 1024), '1,5 MB')
  assertEquals(isPdfAttachment('application/pdf', 'x'), true)
  assertEquals(isPdfAttachment(null, 'NF.PDF'), true)
  assertEquals(isPdfAttachment('image/png', 'foto.png'), false)
})

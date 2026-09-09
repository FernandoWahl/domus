import ExcelJS from 'exceljs'

interface CategoryOption {
  name: string
  type: 'income' | 'expense' | 'both'
}

interface TagOption {
  name: string
}

const INSTRUCTIONS = [
  'Preencha uma linha por transação a partir da linha 2.',
  'Colunas com * no nome são obrigatórias — as demais podem ficar em branco.',
  'Data no formato DD/MM/AAAA.',
  'Valor: use vírgula como separador decimal (ex: 1234,56).',
  'Categoria e Tags devem usar exatamente o mesmo nome já cadastrado no sistema (veja a aba "Categorias e Tags").',
  'Tags: separe múltiplas tags com ponto e vírgula (;).',
]

function addInstructionsSheet(workbook: ExcelJS.Workbook, categories: CategoryOption[], tags: TagOption[], extraLines: string[] = []) {
  const instructionsSheet = workbook.addWorksheet('Instruções')
  instructionsSheet.columns = [{ header: 'Como preencher', key: 'text', width: 90 }]
  instructionsSheet.getRow(1).font = { bold: true }
  ;[...INSTRUCTIONS, ...extraLines].forEach((line) => instructionsSheet.addRow({ text: line }))

  const sheet = workbook.addWorksheet('Categorias e Tags')
  sheet.columns = [
    { header: 'Categorias disponíveis', key: 'category', width: 30 },
    { header: 'Tags disponíveis', key: 'tag', width: 30 },
  ]
  const max = Math.max(categories.length, tags.length)
  for (let i = 0; i < max; i++) {
    sheet.addRow({ category: categories[i]?.name ?? '', tag: tags[i]?.name ?? '' })
  }
  sheet.getRow(1).font = { bold: true }
}

function addDropdown(sheet: ExcelJS.Worksheet, column: string, options: string[], lastRow = 500) {
  if (options.length === 0) return
  // Excel limita fórmulas de lista inline; nomes com vírgula quebrariam a
  // validação, então referenciamos um range oculto em vez de embutir a lista.
  const listSheet = sheet.workbook.getWorksheet('__listas__') ?? sheet.workbook.addWorksheet('__listas__', { state: 'veryHidden' })
  const colIndex = listSheet.columnCount + 1
  options.forEach((opt, i) => {
    listSheet.getCell(i + 1, colIndex).value = opt
  })
  const colLetter = listSheet.getColumn(colIndex).letter
  const formula = `'__listas__'!$${colLetter}$1:$${colLetter}$${options.length}`

  for (let row = 2; row <= lastRow; row++) {
    sheet.getCell(`${column}${row}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [formula],
      showErrorMessage: true,
      errorTitle: 'Valor inválido',
      error: 'Selecione um valor da lista.',
    }
  }
}

export async function generateAccountImportTemplate(categories: CategoryOption[], tags: TagOption[]) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Transações')
  sheet.columns = [
    { header: 'Data*', key: 'date', width: 14 },
    { header: 'Descrição*', key: 'description', width: 30 },
    { header: 'Valor*', key: 'amount', width: 14 },
    { header: 'Tipo*', key: 'type', width: 12 },
    { header: 'Categoria', key: 'category', width: 24 },
    { header: 'Tags', key: 'tags', width: 24 },
    { header: 'Pago', key: 'paid', width: 10 },
    { header: 'Observações', key: 'notes', width: 30 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.getColumn('date').numFmt = '@'
  sheet.getColumn('amount').numFmt = '@'

  addDropdown(sheet, 'D', ['Receita', 'Despesa'])
  addDropdown(sheet, 'E', categories.map((c) => c.name))
  addDropdown(sheet, 'G', ['Sim', 'Não'])

  addInstructionsSheet(workbook, categories, tags, [
    'Tipo: obrigatório, "Receita" ou "Despesa".',
    'Pago: em branco equivale a "Sim".',
  ])

  return workbook.xlsx.writeBuffer()
}

export async function generateCreditCardImportTemplate(categories: CategoryOption[], tags: TagOption[]) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Transações')
  sheet.columns = [
    { header: 'Data da Compra*', key: 'date', width: 16 },
    { header: 'Descrição*', key: 'description', width: 30 },
    { header: 'Valor Total*', key: 'amount', width: 14 },
    { header: 'Tipo', key: 'type', width: 12 },
    { header: 'Fatura', key: 'invoice', width: 14 },
    { header: 'Categoria', key: 'category', width: 24 },
    { header: 'Tags', key: 'tags', width: 24 },
    { header: 'Parcelas', key: 'installments', width: 10 },
    { header: 'Observações', key: 'notes', width: 30 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.getColumn('date').numFmt = '@'
  sheet.getColumn('amount').numFmt = '@'
  sheet.getColumn('invoice').numFmt = '@'

  addDropdown(sheet, 'D', ['Despesa', 'Receita'])
  addDropdown(sheet, 'F', categories.map((c) => c.name))

  addInstructionsSheet(workbook, categories, tags, [
    'Tipo: opcional, "Despesa" (padrão) ou "Receita" (estorno/reembolso na fatura).',
    'Fatura: opcional, formato MM/AAAA (ex: 03/2026). Em branco, a fatura é calculada automaticamente pela Data da Compra e o fechamento do cartão.',
    'Fatura só pode ser preenchida em compras à vista (Parcelas em branco ou 1) — compras parceladas sempre distribuem as faturas automaticamente.',
    'Parcelas: em branco equivale a 1 (à vista). Estorno (Receita) só pode ser lançado à vista.',
  ])

  return workbook.xlsx.writeBuffer()
}

export function downloadWorkbookBuffer(buffer: ExcelJS.Buffer, filename: string) {
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

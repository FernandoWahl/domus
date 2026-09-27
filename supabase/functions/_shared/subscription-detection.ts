import { aiChat, aiMessageContent, type WorkspaceAi } from './ai-client.ts'
import { categoryTypeLabel, type CategoryHint } from './ai-categorize.ts'

// Detecção de assinaturas: padrão recorrente vem do SQL
// (detect_subscription_candidates); a IA só sugere um nome amigável e,
// quando as cobranças ainda não têm categoria, a categoria.

export interface SubscriptionCandidate {
  merchant_key: string
  sample_name: string
  amount: number
  frequency: 'monthly' | 'weekly' | 'yearly'
  day_of_month: number | null
  next_due_date: string
  account_id: string | null
  credit_card_id: string | null
  category_id: string | null
  occurrences: number
  first_date: string
  last_date: string
  transaction_ids: string[]
  confidence: 'high' | 'medium'
}

export interface CandidateNaming {
  name: string
  category: string
}

const FREQUENCY_LABEL: Record<SubscriptionCandidate['frequency'], string> = {
  monthly: 'mensal',
  weekly: 'semanal',
  yearly: 'anual',
}

export function buildNamingPrompt(candidates: SubscriptionCandidate[], categories: CategoryHint[]): string {
  const expenseCategories = categories.filter((c) => c.type === 'expense' || c.type === 'both')
  return [
    'Você identifica assinaturas e cobranças recorrentes de uma família a partir da descrição do extrato.',
    'Para cada item numerado, devolva:',
    '- name: nome curto e amigável do serviço/estabelecimento, como a família chamaria (ex.: "NETFLIX.COM 0800" → "Netflix",',
    '  "PG *SMARTFIT UNID 12" → "Smart Fit"). Sem código, CNPJ, cidade ou sufixo de pagamento. Máximo 40 caracteres.',
    '- category: a categoria da lista abaixo que mais combina, com o nome EXATAMENTE como aparece; "" se nenhuma servir.',
    '  Nunca invente categoria.',
    '',
    'Categorias disponíveis:',
    ...expenseCategories.map((c) => {
      const typeLabel = categoryTypeLabel(c)
      return `- ${c.name}${typeLabel ? ` [${typeLabel}]` : ''}${c.aiInstructions ? ` (dica: ${c.aiInstructions})` : ''}`
    }),
    '',
    'Cobranças:',
    ...candidates.map((c, i) => `${i + 1}. ${c.sample_name} — R$ ${Number(c.amount).toFixed(2)} ${FREQUENCY_LABEL[c.frequency]}`),
  ].join('\n')
}

export function parseNaming(content: string | null | undefined, count: number): Map<number, CandidateNaming> {
  const result = new Map<number, CandidateNaming>()
  if (!content) return result
  try {
    const parsed = JSON.parse(content) as { items?: { index: number; name: string; category: string }[] }
    for (const item of parsed.items ?? []) {
      const idx = Number(item.index) - 1
      if (!Number.isInteger(idx) || idx < 0 || idx >= count) continue
      result.set(idx, {
        name: (item.name ?? '').trim().slice(0, 60),
        category: (item.category ?? '').trim(),
      })
    }
  } catch (err) {
    console.error('[detect-subscriptions] JSON inválido da IA:', err instanceof Error ? err.message : err)
  }
  return result
}

// Best-effort: sem IA, erro ou JSON ruim → Map vazio (front usa a descrição
// do extrato e a categoria mais usada nas cobranças).
export async function suggestNaming(
  candidates: SubscriptionCandidate[],
  categories: CategoryHint[],
  ai: WorkspaceAi,
): Promise<Map<number, CandidateNaming>> {
  if (!ai.configured('classification') || candidates.length === 0) return new Map()
  try {
    const aiResult = await aiChat(ai, 'classification', {
      messages: [{ role: 'user', content: buildNamingPrompt(candidates, categories) }],
      temperature: 0,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'subscription_naming',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    index: { type: 'integer' },
                    name: { type: 'string' },
                    category: { type: 'string' },
                  },
                  required: ['index', 'name', 'category'],
                  additionalProperties: false,
                },
              },
            },
            required: ['items'],
            additionalProperties: false,
          },
        },
      },
    }, { source: 'detect-subscriptions', title: 'Domus Detecção de Assinaturas', timeoutMs: 30_000 })

    if (!aiResult.ok) {
      console.error(`[detect-subscriptions] IA falhou (${aiResult.status}):`, aiResult.error)
      return new Map()
    }
    return parseNaming(aiMessageContent(aiResult.data), candidates.length)
  } catch (err) {
    console.error('[detect-subscriptions] erro ao nomear:', err instanceof Error ? err.message : err)
    return new Map()
  }
}

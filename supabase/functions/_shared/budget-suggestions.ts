import { aiChat, aiMessageContent, type WorkspaceAi } from './ai-client.ts'

// Sugestão de orçamento: números vêm do SQL (RPC suggest_budgets); a IA só
// reescreve o motivo num tom mais natural. Nunca recalcula nada.

export interface BudgetSuggestion {
  category_id: string
  category_name: string
  icon_slug: string | null
  color: string | null
  months_with_spend: number
  avg_amount: number
  median_amount: number
  p75_amount: number
  last_month_amount: number
  trend: 'up' | 'down' | 'flat'
  suggested_limit: number
  existing_budget_id: string | null
  existing_limit: number | null
  credit_card_ids: string[]
  reason_hint: string
}

export function buildReasonPrompt(suggestions: Pick<BudgetSuggestion, 'category_id' | 'category_name' | 'suggested_limit' | 'reason_hint'>[]): string {
  return [
    'Você explica sugestões de orçamento mensal para uma família, em português do Brasil.',
    'Para cada item abaixo, reescreva o motivo em 1 frase curta e natural (no máximo 140 caracteres),',
    'dizendo por que o valor sugerido faz sentido.',
    'Regra mais importante: NUNCA mude nenhum número, valor ou nome de categoria — só reescreva o texto ao redor.',
    'Não use markdown nem emoji. Responda usando o id exatamente como veio.',
    '',
    ...suggestions.map((s) => `${s.category_id} => categoria "${s.category_name}", sugestão R$ ${s.suggested_limit}: ${s.reason_hint}`),
  ].join('\n')
}

export function parseReasons(content: string | null | undefined, validIds: Set<string>): Map<string, string> {
  const result = new Map<string, string>()
  if (!content) return result
  try {
    const parsed = JSON.parse(content) as { reasons?: { id: string; text: string }[] }
    for (const r of parsed.reasons ?? []) {
      const text = (r.text ?? '').trim()
      if (validIds.has(r.id) && text) result.set(r.id, text.slice(0, 200))
    }
  } catch (err) {
    console.error('[suggest-budgets] JSON inválido da IA:', err instanceof Error ? err.message : err)
  }
  return result
}

// Best-effort: sem IA configurada, erro ou JSON ruim → Map vazio e o front
// mostra reason_hint do SQL.
export async function rephraseReasons(suggestions: BudgetSuggestion[], ai: WorkspaceAi): Promise<Map<string, string>> {
  if (!ai.configured('classification') || suggestions.length === 0) return new Map()
  try {
    const aiResult = await aiChat(ai, 'classification', {
      messages: [{ role: 'user', content: buildReasonPrompt(suggestions) }],
      temperature: 0.3,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'budget_reasons',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              reasons: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { id: { type: 'string' }, text: { type: 'string' } },
                  required: ['id', 'text'],
                  additionalProperties: false,
                },
              },
            },
            required: ['reasons'],
            additionalProperties: false,
          },
        },
      },
    }, { source: 'suggest-budgets', title: 'Domus Sugestão de Orçamento', timeoutMs: 30_000 })

    if (!aiResult.ok) {
      console.error(`[suggest-budgets] IA falhou (${aiResult.status}):`, aiResult.error)
      return new Map()
    }
    return parseReasons(aiMessageContent(aiResult.data), new Set(suggestions.map((s) => s.category_id)))
  } catch (err) {
    console.error('[suggest-budgets] erro ao reescrever motivos:', err instanceof Error ? err.message : err)
    return new Map()
  }
}

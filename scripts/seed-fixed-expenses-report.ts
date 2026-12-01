// Seed local: grava o relatório de gastos fixos do mês e a prévia do próximo,
// com o mesmo código da edge function fixed-expenses-report. O seed-dev.mjs
// chama este script só quando a edge function não responde (edge runtime
// parado no Supabase local). Sem IA configurada, o texto do relatório é o
// resumo montado pelo próprio Domus.
//
// Uso: deno run -A scripts/seed-fixed-expenses-report.ts <workspaceId>
// Precisa de SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { saveFixedExpenseReport, todayBR } from '../supabase/functions/_shared/fixed-expenses-service.ts'
import { monthStart, shiftMonth } from '../supabase/functions/_shared/fixed-expenses.ts'

const workspaceId = Deno.args[0]
const url = Deno.env.get('SUPABASE_URL')
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
if (!workspaceId || !url || !key) {
  console.error('Uso: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... deno run -A scripts/seed-fixed-expenses-report.ts <workspaceId>')
  Deno.exit(1)
}

const supabase = createClient(url, key, { auth: { persistSession: false } })
const current = monthStart(todayBR())

try {
  const report = await saveFixedExpenseReport(supabase, workspaceId, { month: current, generatedBy: 'user', notify: true })
  const preview = await saveFixedExpenseReport(supabase, workspaceId, { month: shiftMonth(current, 1), generatedBy: 'user', preview: true })
  console.log(JSON.stringify({ report: report.status, preview: preview.status }))
} catch (err) {
  console.error('Erro ao gerar o relatório de gastos fixos:', err instanceof Error ? err.message : err)
  Deno.exit(1)
}

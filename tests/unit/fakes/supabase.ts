// Client do Supabase falso para testes de composables (tests/unit/import_map.json
// troca '@/lib/supabase' por este arquivo). Cada consulta vira um registro em
// `queries`; a resposta vem do primeiro `respond` que devolver algo.
export type FakeQuery = {
  table: string
  ops: Array<[string, unknown[]]>
}

type Result = { data?: unknown; error?: unknown }
type Responder = (q: FakeQuery) => Result | undefined

export const queries: FakeQuery[] = []
let responders: Responder[] = []

export function resetSupabase() {
  queries.length = 0
  responders = []
}

export function respond(fn: Responder) {
  responders.push(fn)
}

export const has = (q: FakeQuery, op: string) => q.ops.some(([name]) => name === op)
export const argsOf = (q: FakeQuery, op: string) => q.ops.find(([name]) => name === op)?.[1] ?? []

function run(q: FakeQuery): Promise<{ data: unknown; error: unknown }> {
  queries.push(q)
  for (const r of responders) {
    const out = r(q)
    if (out) return Promise.resolve({ data: out.data ?? null, error: out.error ?? null })
  }
  return Promise.resolve({ data: null, error: null })
}

function builder(table: string) {
  const q: FakeQuery = { table, ops: [] }
  const chain: Record<string, unknown> = {}
  for (const op of ['select', 'insert', 'update', 'delete', 'eq', 'order', 'single', 'maybeSingle']) {
    chain[op] = (...args: unknown[]) => {
      q.ops.push([op, args])
      return chain
    }
  }
  chain.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => run(q).then(resolve, reject)
  return chain
}

export const supabase = {
  from: (table: string) => builder(table),
  rpc: (name: string, args: unknown) => run({ table: `rpc:${name}`, ops: [['rpc', [args]]] }),
  storage: {
    from: (bucket: string) => ({
      createSignedUrl: (path: string, ttl: number) => run({ table: `storage:${bucket}`, ops: [['createSignedUrl', [path, ttl]]] }),
    }),
  },
}

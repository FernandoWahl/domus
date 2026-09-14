// Client Supabase fake, em memória — só o suficiente do query builder
// (.from/.select/.update/.delete/.insert/.eq/.in/.or/.order/.limit/
// .single/.maybeSingle + thenable direto) pra rodar os testes de regressão
// de isolamento de tenant sem precisar de um Supabase local. Não simula
// `.or()` de verdade (passa direto) nem RLS — só o suficiente pra provar que
// o CÓDIGO aplica o filtro de workspace_id certo.

type Row = Record<string, any>

export interface FakeCall {
  table: string
  op: 'select' | 'update' | 'delete' | 'insert'
  filters: Record<string, any>
  payload?: any
}

export function makeFakeSupabase(tables: Record<string, Row[]>) {
  const calls: FakeCall[] = []

  function rowMatches(row: Row, filters: Record<string, any>) {
    return Object.entries(filters).every(([k, v]) => {
      if (v && typeof v === 'object' && '$in' in v) return (v.$in as any[]).includes(row[k])
      return row[k] === v
    })
  }

  function builder(table: string) {
    const filters: Record<string, any> = {}
    let op: FakeCall['op'] = 'select'
    let payload: any

    function resolve() {
      calls.push({ table, op, filters: { ...filters }, payload })
      const rows = tables[table] || (tables[table] = [])

      if (op === 'select') {
        const found = rows.filter((r) => rowMatches(r, filters))
        return { data: found, error: null }
      }
      if (op === 'update') {
        const target = rows.filter((r) => rowMatches(r, filters))
        target.forEach((r) => Object.assign(r, payload))
        return { data: target, error: null }
      }
      if (op === 'delete') {
        const before = rows.length
        tables[table] = rows.filter((r) => !rowMatches(r, filters))
        return { data: null, error: null, count: before - tables[table].length }
      }
      if (op === 'insert') {
        const inserted = (Array.isArray(payload) ? payload : [payload]).map((p) => ({ id: crypto.randomUUID(), ...p }))
        rows.push(...inserted)
        return { data: inserted, error: null }
      }
      return { data: null, error: null }
    }

    const chain: any = {
      select() {
        if (op !== 'insert') op = 'select'
        return chain
      },
      update(p: any) {
        op = 'update'
        payload = p
        return chain
      },
      delete() {
        op = 'delete'
        return chain
      },
      insert(p: any) {
        op = 'insert'
        payload = p
        return chain
      },
      eq(col: string, val: any) {
        filters[col] = val
        return chain
      },
      in(col: string, vals: any[]) {
        filters[col] = { $in: vals }
        return chain
      },
      or() {
        return chain
      },
      order() {
        return chain
      },
      limit() {
        return chain
      },
      async single() {
        const r = resolve()
        const first = Array.isArray(r.data) ? r.data[0] ?? null : r.data
        return { data: first, error: r.error }
      },
      async maybeSingle() {
        const r = resolve()
        const first = Array.isArray(r.data) ? r.data[0] ?? null : r.data
        return { data: first, error: r.error }
      },
      then(onFulfilled: any, onRejected: any) {
        return Promise.resolve(resolve()).then(onFulfilled, onRejected)
      },
    }

    return chain
  }

  return {
    from: (table: string) => builder(table),
    rpc: async (_name: string, _args?: any) => ({ data: null, error: null }),
    calls,
    tables,
  }
}

// Client Supabase fake, em memória — só o suficiente do query builder
// (.from/.select/.update/.delete/.insert/.upsert/.eq/.in/.or/.order/.limit/
// .single/.maybeSingle + thenable direto) pra rodar os testes de regressão
// de isolamento de tenant sem precisar de um Supabase local. Não simula
// `.or()` de verdade (passa direto) nem RLS — só o suficiente pra provar que
// o CÓDIGO aplica o filtro de workspace_id certo.

type Row = Record<string, any>

export interface FakeCall {
  table: string
  op: 'select' | 'update' | 'delete' | 'insert' | 'upsert'
  filters: Record<string, any>
  payload?: any
}

// Padrão LIKE (%, _ e escape com \\) → RegExp sem diferenciar maiúsculas.
function ilikeToRegExp(pattern: string): RegExp {
  let source = ''
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]
    if (c === '\\' && i + 1 < pattern.length) source += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    else if (c === '%') source += '.*'
    else if (c === '_') source += '.'
    else source += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${source}$`, 'is')
}

// rpcResponses: função opcional por nome de RPC — recebe os args e devolve
// { data, error }. RPC sem entrada no mapa continua devolvendo data: null
// (comportamento de sempre); usado pra testar lógica que lê o retorno de uma
// RPC real (compute_invoice_period_for_card, recurrence_occurrence_date...).
export function makeFakeSupabase(tables: Record<string, Row[]>, rpcResponses: Record<string, (args?: any) => { data: any; error: any }> = {}) {
  const calls: FakeCall[] = []

  function rowMatches(row: Row, filters: Record<string, any>) {
    return Object.entries(filters).every(([k, v]) => {
      if (v && typeof v === 'object' && '$in' in v) return (v.$in as any[]).includes(row[k])
      if (v && typeof v === 'object' && '$ilike' in v) return ilikeToRegExp(v.$ilike).test(String(row[k] ?? ''))
      if (v && typeof v === 'object' && '$ne' in v) return row[k] !== v.$ne
      if (v && typeof v === 'object' && '$isnull' in v) return row[k] == null
      if (v && typeof v === 'object' && '$notnull' in v) return row[k] != null
      return row[k] === v
    })
  }

  function builder(table: string) {
    const filters: Record<string, any> = {}
    let op: FakeCall['op'] = 'select'
    let payload: any
    let conflictKeys: string[] = []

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
      if (op === 'upsert') {
        // Mesmo efeito do ON CONFLICT DO UPDATE do PostgREST: atualiza só as
        // colunas enviadas na linha que bate nas chaves de conflito.
        const items = Array.isArray(payload) ? payload : [payload]
        const out = items.map((p) => {
          const existing = rows.find((r) => conflictKeys.every((k) => r[k] === p[k]))
          if (existing) return Object.assign(existing, p)
          const created = { id: crypto.randomUUID(), ...p }
          rows.push(created)
          return created
        })
        return { data: out, error: null }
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
        if (op !== 'insert' && op !== 'upsert') op = 'select'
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
      upsert(p: any, opts?: { onConflict?: string }) {
        op = 'upsert'
        payload = p
        conflictKeys = (opts?.onConflict || 'id').split(',').map((k) => k.trim())
        return chain
      },
      eq(col: string, val: any) {
        filters[col] = val
        return chain
      },
      is(col: string, val: any) {
        filters[col] = val === null ? { $isnull: true } : val
        return chain
      },
      neq(col: string, val: any) {
        filters[col] = { $ne: val }
        return chain
      },
      in(col: string, vals: any[]) {
        filters[col] = { $in: vals }
        return chain
      },
      ilike(col: string, pattern: string) {
        filters[col] = { $ilike: pattern }
        return chain
      },
      // Só o caso usado: .not(col, 'is', null).
      not(col: string, op: string, val: any) {
        if (op === 'is' && val === null) filters[col] = { $notnull: true }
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

  // RPC não é simulada (devolve data null), só registrada pra asserção dos args.
  const rpcCalls: { name: string; args?: any }[] = []

  // Storage em memória: bucket → path → bytes. Registra cada operação.
  const files = new Map<string, Map<string, Uint8Array>>()
  const storageCalls: { bucket: string; op: 'upload' | 'download' | 'remove' | 'signedUrl'; path: string | string[]; options?: any }[] = []
  const bucketOf = (bucket: string) => files.get(bucket) ?? files.set(bucket, new Map()).get(bucket)!
  const storage = {
    from: (bucket: string) => ({
      async upload(path: string, body: Uint8Array | Blob, options?: any) {
        storageCalls.push({ bucket, op: 'upload', path, options })
        const bytes = body instanceof Uint8Array ? body : new Uint8Array(await body.arrayBuffer())
        bucketOf(bucket).set(path, bytes)
        return { data: { path }, error: null }
      },
      async download(path: string) {
        storageCalls.push({ bucket, op: 'download', path })
        const bytes = bucketOf(bucket).get(path)
        return bytes ? { data: new Blob([bytes as Uint8Array<ArrayBuffer>]), error: null } : { data: null, error: { message: 'Object not found' } }
      },
      async remove(paths: string[]) {
        storageCalls.push({ bucket, op: 'remove', path: paths })
        paths.forEach((p) => bucketOf(bucket).delete(p))
        return { data: paths.map((name) => ({ name })), error: null }
      },
      async createSignedUrl(path: string, expiresIn: number) {
        storageCalls.push({ bucket, op: 'signedUrl', path, options: { expiresIn } })
        return { data: { signedUrl: `https://signed.test/${bucket}/${path}?ttl=${expiresIn}` }, error: null }
      },
    }),
  }

  return {
    from: (table: string) => builder(table),
    rpc: async (name: string, args?: any) => {
      rpcCalls.push({ name, args })
      return rpcResponses[name] ? rpcResponses[name](args) : { data: null, error: null }
    },
    storage,
    calls,
    rpcCalls,
    storageCalls,
    files,
    tables,
  }
}

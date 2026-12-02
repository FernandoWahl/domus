// Dados bancários e chaves Pix das contas (tela de Contas).
// Banco: supabase/migrations/20261113220000_account_bank_details.sql — os
// CHECKs de lá esperam os valores já normalizados por normalizePixKey e
// normalizeBankFields. O Cato formata o mesmo dado em
// supabase/functions/_shared/cato-accounts.ts.

export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';
export type AccountKind = 'checking' | 'savings' | 'payment' | 'salary';

export const PIX_KEY_TYPES: { value: PixKeyType; label: string; placeholder: string }[] = [
  { value: 'cpf', label: 'CPF', placeholder: '000.000.000-00' },
  { value: 'cnpj', label: 'CNPJ', placeholder: '00.000.000/0000-00' },
  { value: 'email', label: 'E-mail', placeholder: 'voce@exemplo.com' },
  { value: 'phone', label: 'Celular', placeholder: '(11) 91234-5678' },
  { value: 'random', label: 'Aleatória', placeholder: '123e4567-e89b-12d3-a456-426614174000' },
];

export const ACCOUNT_KINDS: { value: AccountKind; label: string }[] = [
  { value: 'checking', label: 'Conta corrente' },
  { value: 'savings', label: 'Poupança' },
  { value: 'payment', label: 'Conta de pagamento' },
  { value: 'salary', label: 'Conta salário' },
];

// Códigos COMPE dos bancos mais comuns (sugestão pelo nome da instituição).
export const KNOWN_BANKS: { code: string; name: string; match: RegExp }[] = [
  { code: '001', name: 'Banco do Brasil', match: /banco do brasil|\bbb\b/i },
  { code: '033', name: 'Santander', match: /santander/i },
  { code: '077', name: 'Inter', match: /\binter\b/i },
  { code: '104', name: 'Caixa Econômica Federal', match: /caixa/i },
  { code: '197', name: 'Stone', match: /stone/i },
  { code: '208', name: 'BTG Pactual', match: /btg/i },
  { code: '212', name: 'Banco Original', match: /original/i },
  { code: '237', name: 'Bradesco', match: /bradesco/i },
  { code: '260', name: 'Nubank', match: /nu ?bank|nubank|\bnu\b/i },
  { code: '290', name: 'PagBank', match: /pagbank|pagseguro/i },
  { code: '323', name: 'Mercado Pago', match: /mercado ?pago/i },
  { code: '336', name: 'C6 Bank', match: /\bc6\b/i },
  { code: '341', name: 'Itaú', match: /ita[uú]/i },
  { code: '380', name: 'PicPay', match: /picpay/i },
  { code: '403', name: 'Cora', match: /\bcora\b/i },
  { code: '422', name: 'Safra', match: /safra/i },
  { code: '655', name: 'Neon / Votorantim', match: /neon|votorantim/i },
  { code: '748', name: 'Sicredi', match: /sicredi/i },
  { code: '756', name: 'Sicoob', match: /sicoob/i },
];

/** Banco pelo nome da conta/instituição (ex.: "Conta C6" → 336). */
export const suggestBank = (...names: (string | null | undefined)[]): { code: string; name: string } | null => {
  const text = names.filter(Boolean).join(' ');
  if (!text.trim()) return null;
  const found = KNOWN_BANKS.find((b) => b.match.test(text));
  return found ? { code: found.code, name: found.name } : null;
};

export const bankNameByCode = (code: string | null | undefined): string | null =>
  (code ? KNOWN_BANKS.find((b) => b.code === code)?.name ?? null : null);

const onlyDigits = (s: string) => (s || '').replace(/\D/g, '');

/** Dígitos verificadores de CPF (11) e CNPJ (14). */
export const isValidCpf = (raw: string): boolean => {
  const d = onlyDigits(raw);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
};

export const isValidCnpj = (raw: string): boolean => {
  const d = onlyDigits(raw);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((s, w, i) => s + Number(d[i]) * w, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Domínio em partes separadas por ponto, sem partes vazias ("a@b.com.br").
const EMAIL = /^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/;

/** Tipo provável do que a pessoa colou (pra pré-selecionar). */
export const guessPixKeyType = (raw: string): PixKeyType | null => {
  const v = (raw || '').trim();
  if (!v) return null;
  if (UUID.test(v)) return 'random';
  if (EMAIL.test(v)) return 'email';
  if (v.startsWith('+')) return 'phone';
  const d = onlyDigits(v);
  if (d.length === 14 && isValidCnpj(d)) return 'cnpj';
  if (d.length === 11 && isValidCpf(d)) return 'cpf';
  if (d.length === 10 || d.length === 11 || (d.length === 13 && d.startsWith('55'))) return 'phone';
  return null;
};

/** Valor no formato que o banco guarda, ou erro em português. */
export const normalizePixKey = (type: PixKeyType, raw: string): { value: string } | { error: string } => {
  const v = (raw || '').trim();
  if (!v) return { error: 'Informe a chave.' };
  switch (type) {
    case 'cpf': {
      const d = onlyDigits(v);
      return isValidCpf(d) ? { value: d } : { error: 'CPF inválido.' };
    }
    case 'cnpj': {
      const d = onlyDigits(v);
      return isValidCnpj(d) ? { value: d } : { error: 'CNPJ inválido.' };
    }
    case 'email': {
      const e = v.toLowerCase();
      return EMAIL.test(e) && e.length <= 77 ? { value: e } : { error: 'E-mail inválido.' };
    }
    case 'phone': {
      let d = onlyDigits(v);
      if (d.length === 13 && d.startsWith('55')) d = d.slice(2);
      return d.length === 10 || d.length === 11 ? { value: `+55${d}` } : { error: 'Celular com DDD, ex.: (11) 91234-5678.' };
    }
    case 'random':
      return UUID.test(v) ? { value: v.toLowerCase() } : { error: 'Chave aleatória tem o formato 123e4567-e89b-12d3-a456-426614174000.' };
  }
};

/** Como mostrar/copiar a chave. */
export const formatPixKey = (type: PixKeyType, value: string): string => {
  switch (type) {
    case 'cpf':
      return value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    case 'cnpj':
      return value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    case 'phone': {
      const d = value.replace(/^\+55/, '');
      return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    }
    default:
      return value;
  }
};

export const formatDocument = (doc: string | null | undefined): string => {
  const d = onlyDigits(doc ?? '');
  if (d.length === 11) return formatPixKey('cpf', d);
  if (d.length === 14) return formatPixKey('cnpj', d);
  return doc ?? '';
};

export interface BankFieldsInput {
  bank_code?: string | null;
  bank_name?: string | null;
  branch?: string | null;
  account_number?: string | null;
  account_kind?: AccountKind | '' | null;
  holder_name?: string | null;
  holder_document?: string | null;
  notes?: string | null;
}

export type BankFields = { [K in keyof BankFieldsInput]-?: Exclude<BankFieldsInput[K], ''> | null };

/**
 * Limpa e valida os campos do formulário. Agência e conta aceitam dígito
 * ("1234-5", "12345-X"); espaços e pontos saem.
 */
export const normalizeBankFields = (input: BankFieldsInput): { fields: BankFields } | { error: string } => {
  const text = (s: string | null | undefined) => (s ?? '').trim() || null;
  const code = onlyDigits(input.bank_code ?? '');
  if (code && code.length > 3) return { error: 'Código do banco tem 3 dígitos (ex.: 336).' };
  const bankCode = code ? code.padStart(3, '0') : null;

  const withDigit = (s: string | null | undefined) => {
    const v = (s ?? '').replace(/[\s.]/g, '').toUpperCase();
    return v || null;
  };
  const branch = withDigit(input.branch);
  if (branch && !/^[0-9]{1,5}(-[0-9X])?$/.test(branch)) return { error: 'Agência: só números, com dígito opcional (ex.: 0001 ou 1234-5).' };
  const account = withDigit(input.account_number);
  if (account && !/^[0-9]{1,20}(-[0-9X])?$/.test(account)) return { error: 'Conta: só números, com dígito opcional (ex.: 12345678-9).' };

  const doc = onlyDigits(input.holder_document ?? '');
  if (doc && !(doc.length === 11 ? isValidCpf(doc) : doc.length === 14 ? isValidCnpj(doc) : false)) {
    return { error: 'CPF/CNPJ do titular inválido.' };
  }
  const kind = input.account_kind || null;
  if (kind && !ACCOUNT_KINDS.some((k) => k.value === kind)) return { error: 'Tipo de conta inválido.' };

  return {
    fields: {
      bank_code: bankCode,
      bank_name: text(input.bank_name) ?? bankNameByCode(bankCode),
      branch,
      account_number: account,
      account_kind: kind,
      holder_name: text(input.holder_name),
      holder_document: doc || null,
      notes: text(input.notes),
    },
  };
};

export const hasAnyBankField = (f: Partial<BankFields> | null | undefined): boolean =>
  !!f && Object.entries(f).some(([k, v]) => k !== 'notes' && v != null && v !== '');

/** Bloco pra colar numa conversa ("me passa seus dados"). */
export const bankDetailsText = (
  f: Partial<BankFields> | null | undefined,
  pixKeys: { key_type: PixKeyType; key_value: string; label?: string | null }[] = [],
): string => {
  const lines: string[] = [];
  if (f?.bank_code || f?.bank_name) lines.push(`Banco: ${[f.bank_code, f.bank_name].filter(Boolean).join(' - ')}`);
  if (f?.branch) lines.push(`Agência: ${f.branch}`);
  if (f?.account_number) {
    const kind = ACCOUNT_KINDS.find((k) => k.value === f.account_kind)?.label;
    lines.push(`${kind ?? 'Conta'}: ${f.account_number}`);
  }
  if (f?.holder_name) lines.push(`Titular: ${f.holder_name}`);
  if (f?.holder_document) lines.push(`${f.holder_document.length === 14 ? 'CNPJ' : 'CPF'}: ${formatDocument(f.holder_document)}`);
  for (const k of pixKeys) {
    const type = PIX_KEY_TYPES.find((t) => t.value === k.key_type)?.label ?? k.key_type;
    lines.push(`Pix (${type}${k.label ? ` · ${k.label}` : ''}): ${formatPixKey(k.key_type, k.key_value)}`);
  }
  return lines.join('\n');
};

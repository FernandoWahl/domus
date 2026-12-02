// "2 kg de arroz", "coca 2", "3 iogurte (sem açúcar)", "leite x4" →
// nome, quantidade, unidade e observação. Tudo opcional: o que não casar
// fica no nome. Usado no campo de adicionar da lista de compras.

export interface ParsedShoppingItem {
  name: string;
  quantity: number | null;
  unit: string | null;
  note: string | null;
}

// Grafias aceitas → unidade gravada.
const UNIT_ALIASES: Record<string, string> = {
  kg: 'kg', kilo: 'kg', kilos: 'kg', quilo: 'kg', quilos: 'kg',
  g: 'g', gr: 'g', grama: 'g', gramas: 'g',
  l: 'L', lt: 'L', litro: 'L', litros: 'L',
  ml: 'ml',
  un: 'un', und: 'un', unid: 'un', unidade: 'un', unidades: 'un',
  pct: 'pct', pc: 'pct', pacote: 'pct', pacotes: 'pct',
  cx: 'cx', caixa: 'cx', caixas: 'cx',
  dz: 'dúzia', duzia: 'dúzia', dúzia: 'dúzia', duzias: 'dúzia', dúzias: 'dúzia',
  lata: 'lata', latas: 'lata',
  garrafa: 'garrafa', garrafas: 'garrafa',
  saco: 'saco', sacos: 'saco',
  bandeja: 'bandeja', bandejas: 'bandeja',
  maço: 'maço', maco: 'maço', maços: 'maço', macos: 'maço',
  rolo: 'rolo', rolos: 'rolo',
  fardo: 'fardo', fardos: 'fardo',
};

const NUMBER = '(\\d+(?:[.,]\\d+)?)';
const UNIT = `(${Object.keys(UNIT_ALIASES).sort((a, b) => b.length - a.length).join('|')})`;

const toNumber = (raw: string) => {
  const n = Number(raw.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

// "(...)" no fim do texto, sem ")" dentro: o primeiro "(" depois do penúltimo ")".
// O texto já vem com espaços normalizados e sem espaço nas pontas.
function trailingParenthesis(text: string): { index: number; inner: string } | null {
  if (!text.endsWith(')')) return null;
  const close = text.length - 1;
  const previousClose = text.lastIndexOf(')', close - 1);
  const open = text.indexOf('(', previousClose + 1);
  if (open === -1 || open >= close) return null;
  return { index: open, inner: text.slice(open + 1, close) };
}

export function parseShoppingItem(input: string): ParsedShoppingItem {
  let text = input.replace(/\s+/g, ' ').trim();
  let note: string | null = null;

  // Observação: "(sem açúcar)" ou "arroz - tio joão"
  // (sem regex: /\(([^)]*)\)\s*$/ e /\s+-\s+(.+)$/ têm backtracking quadrático)
  const paren = trailingParenthesis(text);
  if (paren) {
    note = paren.inner.trim() || null;
    text = text.slice(0, paren.index).trim();
  } else {
    const dashAt = text.indexOf(' - ');
    if (dashAt !== -1 && dashAt + 3 < text.length) {
      note = text.slice(dashAt + 3).trim() || null;
      text = text.slice(0, dashAt).trim();
    }
  }

  let quantity: number | null = null;
  let unit: string | null = null;

  const leading = text.match(new RegExp(`^${NUMBER}\\s*${UNIT}?\\.?\\s+(?:de\\s+)?(.+)$`, 'i'));
  const trailing = text.match(new RegExp(`^(.+?)\\s+${NUMBER}\\s*${UNIT}?\\.?$`, 'i'));
  const times = text.match(new RegExp(`^(.+?)\\s+x\\s*${NUMBER}$|^${NUMBER}\\s*x\\s+(.+)$`, 'i'));

  if (times) {
    quantity = toNumber(times[2] ?? times[3]);
    text = (times[1] ?? times[4]).trim();
  } else if (leading) {
    quantity = toNumber(leading[1]);
    unit = leading[2] ? UNIT_ALIASES[leading[2].toLowerCase()] ?? null : null;
    text = leading[3].trim();
  } else if (trailing && !trailing[3]) {
    // Número solto no fim é quantidade ("coca 2"); com unidade ("arroz 5kg",
    // "café 500g") é o tamanho do produto e fica no nome.
    quantity = toNumber(trailing[2]);
    text = trailing[1].trim();
  }

  if (!text) return { name: input.trim(), quantity: null, unit: null, note };
  return { name: text.charAt(0).toUpperCase() + text.slice(1), quantity, unit, note };
}

export function formatShoppingQuantity(quantity: number | null | undefined, unit: string | null | undefined): string {
  if (quantity == null) return unit ?? '';
  const q = Number(quantity).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  return `${q} ${unit ?? 'un'}`;
}

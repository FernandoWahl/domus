// Enriquecimento de cadastros simples (nome + cor + descrição pra IA) por IA:
// tags (Management > Tags) e localizações/marcas de estoque (Inventory >
// Cadastros). Menu "IA" das telas:
//   - descrições: gera ai_instructions pros registros que não têm;
//   - cores: escolhe a cor de cada registro pela paleta do app, a partir do
//     nome e da descrição.
// E o botão "Gerar com IA" do form de localização/marca (1 nome, não salva).
// Só prompt + parse aqui (puro, testável); a edge function enrich-catalog
// faz a chamada e grava.
import { trimChars } from './text-utils.ts';

export type CatalogEntity = 'tags' | 'estoque_locations' | 'estoque_brands' | 'categories';

export const CATALOG_ENTITIES: CatalogEntity[] = ['tags', 'estoque_locations', 'estoque_brands', 'categories'];

// Contexto por cadastro: o que o registro é e pra que outra IA usa a
// descrição (é isso que torna a dica útil, não genérica).
const ENTITY_CONTEXT: Record<CatalogEntity, { plural: string; usage: string; examples: string }> = {
  tags: {
    plural: 'tags de transações financeiras pessoais',
    usage: 'Outra IA vai ler a descrição pra decidir se uma transação deveria receber essa tag, só pelo nome do estabelecimento/descrição da transação.',
    examples: 'exemplos de contexto, estabelecimentos ou padrões de descrição em que a tag faria sentido',
  },
  estoque_locations: {
    plural: 'locais da casa onde itens de estoque doméstico ficam guardados',
    usage: 'Outra IA vai ler a descrição pra decidir em qual local guardar cada item novo do estoque (alimentos, limpeza, higiene etc).',
    examples: 'que tipo de item costuma ficar nesse local (ex: refrigerados, secos, produtos de limpeza) e o que não deve ir pra lá',
  },
  categories: {
    plural: 'categorias de finanças pessoais (e de estoque doméstico/objetivos, quando indicado)',
    usage: 'Outra IA vai ler a descrição pra decidir em qual categoria encaixar cada transação (ou item de estoque), só pelo nome do estabelecimento/descrição. Respeite o tipo indicado entre colchetes e, em subcategoria, a categoria-pai.',
    examples: 'exemplos de estabelecimentos, marcas ou padrões de descrição típicos dessa categoria no Brasil',
  },
  estoque_brands: {
    plural: 'marcas de produtos do estoque doméstico',
    usage: 'Outra IA vai ler a descrição da marca pra ajudar a categorizar e etiquetar os itens dessa marca.',
    examples: 'o segmento da marca e os tipos de produto que ela costuma fabricar (ex: laticínios, limpeza, bebidas)',
  },
};

// Mesma paleta de src/utils/colors.ts (PRESET_COLORS) — manter em sincronia.
// O nome vai no prompt: modelo escolhe melhor por "verde" do que por hex.
export const CATALOG_COLOR_PALETTE: { hex: string; name: string }[] = [
  { hex: '#ef4444', name: 'vermelho' },
  { hex: '#f97316', name: 'laranja' },
  { hex: '#f59e0b', name: 'âmbar' },
  { hex: '#84cc16', name: 'verde-limão' },
  { hex: '#10b981', name: 'verde' },
  { hex: '#14b8a6', name: 'verde-azulado' },
  { hex: '#06b6d4', name: 'ciano' },
  { hex: '#3b82f6', name: 'azul' },
  { hex: '#6366f1', name: 'índigo' },
  { hex: '#8b5cf6', name: 'violeta' },
  { hex: '#ec4899', name: 'rosa' },
  { hex: '#64748b', name: 'cinza' },
];

const PALETTE_HEXES = new Set(CATALOG_COLOR_PALETTE.map((c) => c.hex));

// Mesmo limite da geração individual de tag (suggest-tag-instructions).
const MAX_DESCRIPTION_WORDS = 20;
const MAX_DESCRIPTION_CHARS = 300;

export interface CatalogRecordForEnrich {
  index: number;
  name: string;
  description?: string | null;
  // Só categorias: tipo legível (receita, despesa, transferência, estoque,
  // objetivo) e nome da categoria-pai quando for subcategoria.
  typeLabel?: string | null;
  parentName?: string | null;
}

// "Alimentação › Restaurante [despesa]" — pai e tipo só quando existirem.
export function recordLabel(r: CatalogRecordForEnrich): string {
  return `${r.parentName ? `${r.parentName} › ` : ''}${r.name}${r.typeLabel ? ` [${r.typeLabel}]` : ''}`;
}

export function isCatalogEntity(value: unknown): value is CatalogEntity {
  return typeof value === 'string' && (CATALOG_ENTITIES as string[]).includes(value);
}

export function isBlank(value: string | null | undefined): boolean {
  return !value || value.trim() === '';
}

function descriptionRules(entity: CatalogEntity): string[] {
  const ctx = ENTITY_CONTEXT[entity];
  return [
    ctx.usage,
    '',
    `Escreva uma dica curta (no máximo ${MAX_DESCRIPTION_WORDS} palavras), em português, com ${ctx.examples}.`,
    'Texto corrido, sem aspas, sem markdown, sem introdução.',
  ];
}

export function buildDescriptionsPrompt(entity: CatalogEntity, records: CatalogRecordForEnrich[]): string {
  return [
    `Os registros abaixo são ${ENTITY_CONTEXT[entity].plural}.`,
    ...descriptionRules(entity),
    'Responda uma entrada por registro, usando o index.',
    '',
    'Registros:',
    ...records.map((r) => `${r.index}. ${recordLabel(r)}`),
  ].join('\n');
}

// "Gerar com IA" de um registro só (form) — resposta em texto puro.
export function buildSingleDescriptionPrompt(entity: CatalogEntity, name: string): string {
  return [
    `Registro: "${name}" (cadastro de ${ENTITY_CONTEXT[entity].plural}).`,
    ...descriptionRules(entity),
    'Responda só com a dica.',
  ].join('\n');
}

export const DESCRIPTIONS_SCHEMA = {
  name: 'catalog_descriptions',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: { index: { type: 'integer' }, description: { type: 'string' } },
          required: ['index', 'description'],
          additionalProperties: false,
        },
      },
    },
    required: ['items'],
    additionalProperties: false,
  },
};

export function cleanDescription(text: string): string {
  return trimChars(text, '"\'', { whitespace: true }).replace(/\s+/g, ' ').slice(0, MAX_DESCRIPTION_CHARS).trim();
}

// index -> descrição limpa. Ignora index fora do lote e texto vazio.
export function parseDescriptions(content: string | null | undefined, validIndexes: Set<number>): Map<number, string> {
  const result = new Map<number, string>();
  if (!content) return result;
  let parsed: { items?: { index: number; description: string }[] };
  try {
    parsed = JSON.parse(content);
  } catch {
    return result;
  }
  for (const item of parsed.items ?? []) {
    if (!validIndexes.has(item?.index) || typeof item.description !== 'string') continue;
    const text = cleanDescription(item.description);
    if (text) result.set(item.index, text);
  }
  return result;
}

// Critério de cor por cadastro. Tags/localizações: significado do nome.
// Marcas: identidade visual real (logo/embalagem) — Coca-Cola é vermelha
// pelo que o usuário vê na prateleira, não pelo segmento "bebidas".
const COLOR_RULES: Record<CatalogEntity, string[]> = {
  tags: [
    'Escolha pelo significado do nome e da descrição, com associações comuns (ex: saúde → verde,',
    'lazer → rosa, urgente/contas → vermelho, trabalho → azul, casa → âmbar, genérico → cinza).',
    'Registros de tema parecido podem repetir cor; temas diferentes devem variar.',
  ],
  estoque_locations: [
    'Escolha pelo significado do nome e da descrição, com associações comuns (ex: geladeira/freezer → ciano,',
    'área de serviço/limpeza → verde-azulado, despensa → âmbar, banheiro → azul, genérico → cinza).',
    'Locais de tema parecido podem repetir cor; temas diferentes devem variar.',
  ],
  categories: [
    'São só categorias PRINCIPAIS (as subcategorias herdam a cor delas). Escolha pelo significado e pelo tipo:',
    '[despesa] → cores variadas por tema (alimentação → laranja, moradia → âmbar, transporte → azul, saúde → verde,',
    'lazer → rosa, educação → índigo, contas/impostos/dívidas → vermelho, tecnologia → violeta, genérico → cinza);',
    '[receita] → preferir verde, verde-azulado, ciano ou azul (salário → verde, investimentos → verde-azulado);',
    '[transferência] e categorias de ajuste/cartão (movimentação, não gasto) → cinza ou ciano.',
    'Evite repetir cor entre categorias principais do mesmo tipo, a não ser que o tema seja o mesmo.',
  ],
  estoque_brands: [
    'Use a cor PRINCIPAL da identidade visual real da marca (logo e embalagem mais conhecidos),',
    'convertida pra cor mais próxima da paleta. Ex: Coca-Cola → vermelho, Heineken → verde,',
    'Nestlé → cinza, Ypê → verde, Omo → azul, Nescau → verde, Fanta → laranja, Milka → violeta.',
    'Preto, branco ou prata → cinza; dourado ou amarelo → âmbar; marrom → laranja. Marcas diferentes podem',
    'repetir cor se a identidade for parecida. Só se não conhecer a marca, escolha pelo segmento/descrição',
    '(ex: laticínios → azul, limpeza → verde-azulado, bebidas → vermelho, genérico → cinza).',
  ],
};

export function buildColorsPrompt(entity: CatalogEntity, records: CatalogRecordForEnrich[]): string {
  return [
    `Escolha uma cor pra cada um dos ${ENTITY_CONTEXT[entity].plural} abaixo.`,
    ...COLOR_RULES[entity],
    'Use SOMENTE um hex da paleta.',
    '',
    'Paleta:',
    ...CATALOG_COLOR_PALETTE.map((c) => `- ${c.hex} (${c.name})`),
    '',
    'Registros:',
    ...records.map((r) => `${r.index}. ${recordLabel(r)}${isBlank(r.description) ? '' : ` — ${r.description!.trim()}`}`),
  ].join('\n');
}

export const COLORS_SCHEMA = {
  name: 'catalog_colors',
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
            color: { type: 'string', enum: CATALOG_COLOR_PALETTE.map((c) => c.hex) },
          },
          required: ['index', 'color'],
          additionalProperties: false,
        },
      },
    },
    required: ['items'],
    additionalProperties: false,
  },
};

// index -> hex da paleta. Nem todo provedor respeita o enum do schema, então
// valida de novo: cor fora da paleta é descartada (registro mantém a atual).
export function parseColors(content: string | null | undefined, validIndexes: Set<number>): Map<number, string> {
  const result = new Map<number, string>();
  if (!content) return result;
  let parsed: { items?: { index: number; color: string }[] };
  try {
    parsed = JSON.parse(content);
  } catch {
    return result;
  }
  for (const item of parsed.items ?? []) {
    if (!validIndexes.has(item?.index) || typeof item.color !== 'string') continue;
    const hex = item.color.trim().toLowerCase();
    if (PALETTE_HEXES.has(hex)) result.set(item.index, hex);
  }
  return result;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

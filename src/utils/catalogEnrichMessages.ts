// Texto dos avisos das ações de IA em lote nos cadastros (useCatalogEnrich).
// Puro, sem dependência de Vue — testável isolado.

export interface CatalogEnrichResult {
  processed: number;
  updated: number;
  failed: number;
  remaining: number;
}

// Nome do registro no aviso (todos femininos: "tag", "localização", "marca").
export interface CatalogNoun {
  singular: string;
  plural: string;
}

const count = (n: number, singular: string, plural: string) => `${n} ${n === 1 ? singular : plural}`;

// Complemento comum: falhas de gravação e o que ficou pro próximo clique.
function tail(r: CatalogEnrichResult): string {
  return (r.failed ? ` ${count(r.failed, 'não pôde ser salva', 'não puderam ser salvas')}.` : '')
    + (r.remaining ? ` Ainda faltam ${r.remaining} — rode de novo pra continuar.` : '');
}

// Aviso final de "Preencher descrições". null = nada preenchido (a tela
// mostra como erro, não como sucesso).
export function describeFillResult(r: CatalogEnrichResult, noun: CatalogNoun): string | null {
  if (r.updated === 0 && r.failed === 0) return null;
  return `${count(r.updated, 'descrição preenchida', 'descrições preenchidas')} de ${count(r.processed, `${noun.singular} sem descrição`, `${noun.plural} sem descrição`)}.${tail(r)}`;
}

export function describeColorsResult(r: CatalogEnrichResult, noun: CatalogNoun): string {
  if (r.updated === 0) {
    return `Nenhuma cor mudou — ${r.processed === 1 ? `a ${noun.singular} já estava` : `as ${r.processed} ${noun.plural} já estavam`} na cor sugerida.${tail(r)}`;
  }
  return `${count(r.updated, `${noun.singular} mudou`, `${noun.plural} mudaram`)} de cor (de ${r.processed}).${tail(r)}`;
}

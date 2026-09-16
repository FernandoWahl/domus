export interface UnitOption {
  value: string;
  label: string;
}

// Só unidades de contagem — item não rastreia peso/volume, só "quantas
// tem". Banco continua salvando o identificador (value); label é só
// exibição.
export const UNIT_OPTIONS: UnitOption[] = [
  { value: 'un', label: 'Unidade' },
  { value: 'pacote', label: 'Pacote' },
  { value: 'garrafa', label: 'Garrafa' },
  { value: 'caixa', label: 'Caixa' },
];

export function unitLabel(code?: string | null): string {
  return UNIT_OPTIONS.find((u) => u.value === code)?.label ?? code ?? '';
}

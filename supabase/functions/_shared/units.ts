// Espelha src/utils/units.ts — duplicado aqui porque o app front-end e as
// edge functions (Deno) não compartilham bundle. Mudou lá, muda aqui junto.
export interface UnitOption {
  value: string;
  label: string;
}

export const UNIT_OPTIONS: UnitOption[] = [
  { value: 'un', label: 'Unidade' },
  { value: 'pacote', label: 'Pacote' },
  { value: 'garrafa', label: 'Garrafa' },
  { value: 'caixa', label: 'Caixa' },
]

export function unitLabel(code?: string | null): string {
  return UNIT_OPTIONS.find((u) => u.value === code)?.label ?? code ?? ''
}

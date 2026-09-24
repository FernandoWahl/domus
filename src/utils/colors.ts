// Paleta padrão do seletor de cor (ColorSwatchPicker) — mesmas cores usadas
// na criação rápida de tag/categoria.
export const PRESET_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#14b8a6',
  '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#64748b',
];

export const randomPresetColor = (): string =>
  PRESET_COLORS[Math.floor(Math.random() * PRESET_COLORS.length)];

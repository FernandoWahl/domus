// Identidade visual de ação de IA: ícone "ai" (sparkles, ActionIcon) + tom da
// marca em fundo suave com borda. Diferente do Button primary (âmbar sólido)
// e do outline (cinza) — o usuário reconhece de relance que o botão chama IA
// (gasta crédito, pode demorar, resultado é sugestão). Use AiButton; estas
// classes existem pra gatilhos que não são <button> próprio (ex: o botão do
// DropdownMenu "IA" nas listagens).
export const AI_SURFACE_CLASS =
  'border border-brand-500/40 bg-brand-500/10 text-brand-700 hover:bg-brand-500/20 ' +
  'dark:border-brand-400/30 dark:bg-brand-500/[0.12] dark:text-brand-400 dark:hover:bg-brand-500/20 ' +
  'transition-colors disabled:cursor-not-allowed disabled:opacity-50';

// Gatilho do DropdownMenu "IA" (mesma altura dos outros botões da toolbar).
export const AI_TRIGGER_CLASS = `h-11 flex items-center gap-1.5 px-3 rounded-lg text-sm font-medium whitespace-nowrap ${AI_SURFACE_CLASS}`;

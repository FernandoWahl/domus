// Regras de receitas (Casa › Cozinha). A fonte única fica nas edge functions
// (supabase/functions/_shared/recipes.ts, sem dependência de Deno); o app web
// reexporta daqui para manter o caminho @/utils/recipes.
export * from '../../supabase/functions/_shared/recipes'

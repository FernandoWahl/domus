-- Tema do app por pessoa (claro ou escuro), ao lado de show_balances.
-- O padrão continua escuro; dentro do app Android (WebView) o tema fica
-- escuro nesta primeira versão, independente da escolha.
alter table public.profiles
  add column if not exists theme text not null default 'dark';

alter table public.profiles
  drop constraint if exists profiles_theme_check;
alter table public.profiles
  add constraint profiles_theme_check check (theme in ('light', 'dark'));

-- Categorização few-shot: exemplos de como o próprio workspace categoriza,
-- mandados no prompt da IA junto com a lista de categorias.
--
-- normalize_merchant_key: chave estável da descrição de uma transação, pra
-- agrupar variações do mesmo estabelecimento ("NETFLIX.COM 0800123" e
-- "Netflix.com 0800987" → "netflix com"). Remove tokens com dígito (códigos
-- de pedido/autorização mudam a cada cobrança), pontuação, prefixos de
-- adquirente ("PG *", "IFD*", "MP *") e fica com as 3 primeiras palavras.
-- Espelhada em normalizeMerchantKey (supabase/functions/_shared/ai-categorize.ts)
-- — mudou aqui, muda lá.
create or replace function public.normalize_merchant_key(p_text text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select array_to_string(
    (regexp_split_to_array(
      regexp_replace(
        btrim(regexp_replace(regexp_replace(regexp_replace(
          lower(coalesce(p_text, '')),
          '\S*\d\S*', ' ', 'g'),
          '[^a-zà-öø-ÿ]+', ' ', 'g'),
          '\s+', ' ', 'g')),
        '^(pg|pag|ifd|mp|pp|dl|ec|pix) ', ''),
      ' '))[1:3],
    ' ')
$$;

-- Exemplos: transações que o usuário categorizou (category_source = 'manual',
-- inclui as lançadas por assinatura) nos últimos 12 meses, agrupadas por
-- chave + tipo, com a categoria mais usada pra cada chave. Transferências e
-- categorias de sistema (Ajuste de Saldo, Pagamento de fatura…) ficam de fora
-- — não ensinam nada sobre compra.
create or replace function public.get_category_examples(p_workspace_id uuid, p_limit int default 400)
returns table (merchant_key text, sample_description text, category_name text, type text, n bigint)
language sql
stable
security invoker
set search_path to 'public'
as $$
  with base as (
    select
      public.normalize_merchant_key(t.merchant_name) as merchant_key,
      t.merchant_name,
      t.type,
      c.name as category_name,
      t.date
    from public.transactions t
    join public.categories_resolved c on c.id = t.category_id and c.workspace_id = t.workspace_id
    where t.workspace_id = p_workspace_id
      and t.category_source = 'manual'
      and t.type in ('income', 'expense')
      and c.system_key is null
      and not c.is_hidden
      and t.date >= now() - interval '12 months'
      and coalesce(t.merchant_name, '') <> ''
  ),
  counted as (
    select
      b.merchant_key,
      b.type,
      b.category_name,
      count(*) as n,
      (array_agg(b.merchant_name order by b.date desc))[1] as sample_description,
      row_number() over (partition by b.merchant_key, b.type order by count(*) desc, max(b.date) desc) as rn
    from base b
    where b.merchant_key <> ''
    group by b.merchant_key, b.type, b.category_name
  )
  select c.merchant_key, c.sample_description, c.category_name, c.type, c.n
  from counted c
  where c.rn = 1
  order by c.n desc, c.merchant_key
  limit greatest(coalesce(p_limit, 400), 0)
$$;

grant execute on function public.normalize_merchant_key(text) to authenticated, service_role;
grant execute on function public.get_category_examples(uuid, int) to authenticated, service_role;

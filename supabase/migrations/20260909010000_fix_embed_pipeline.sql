-- Reativa o pipeline de embeddings (search_transactions/search_memories
-- dependem de transactions.embedding/memories.embedding, hoje sempre vazio —
-- ver docs/06-status-e-pendencias.md item 5).
--
-- O schema antigo tinha triggers embed-memories/embed-transactions com um
-- JWT de produção hardcoded na definição do trigger (commitado no dump) —
-- por isso foram excluídos na reconstrução. Esta versão não repete o erro:
-- segredo e URL ficam no Supabase Vault, nunca em texto puro em arquivo
-- nenhum (ALTER DATABASE ... SET não é permitido no Postgres gerenciado da
-- Supabase, nem local nem produção — por isso os dois vão pro Vault em vez
-- de current_setting). Configurados à parte, fora de migration:
--   select vault.create_secret('<valor-do-EMBED_WEBHOOK_SECRET>', 'embed_webhook_secret');
--   select vault.create_secret('<url-da-function-embed-data>', 'embed_data_url');

create extension if not exists pg_net;

create or replace function public.trigger_embed_data() returns trigger
  language plpgsql
  security definer
  set search_path to 'public'
as $$
declare
  v_secret text;
  v_url text;
begin
  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'embed_webhook_secret';

  select decrypted_secret into v_url
  from vault.decrypted_secrets
  where name = 'embed_data_url';

  -- Sem secret/URL configurados (ex: ambiente novo antes do setup manual),
  -- não derruba a transação — só não embeda. Nunca deve travar o insert.
  if v_secret is null or v_url is null then
    return new;
  end if;

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_secret,
      'Content-Type', 'application/json'
    ),
    body := jsonb_build_object('type', tg_op, 'table', tg_table_name, 'record', row_to_json(new))
  );

  return new;
end;
$$;

-- Lista de colunas no "of" evita reprocessar embedding quando só campos
-- operacionais mudam (done, paid) sem alterar o conteúdo semântico.
drop trigger if exists embed_transactions on public.transactions;
create trigger embed_transactions
  after insert or update of merchant_name, amount, type, category_id, notes
  on public.transactions
  for each row execute function public.trigger_embed_data();

drop trigger if exists embed_memories on public.memories;
create trigger embed_memories
  after insert or update of content
  on public.memories
  for each row execute function public.trigger_embed_data();

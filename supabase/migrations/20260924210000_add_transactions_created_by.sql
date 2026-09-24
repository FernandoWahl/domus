-- Quem criou a transação.
--
-- created_by é preenchido pelo banco com auth.uid() (sessão do usuário: front,
-- edge functions chamadas com o JWT dele). Caminhos com service_role (Cato no
-- chat/Telegram) informam o usuário explicitamente. Com usuário logado o valor
-- enviado pelo cliente é ignorado (não dá pra se passar por outro membro), e o
-- autor nunca muda num UPDATE.

alter table public.transactions
  add column created_by uuid references public.profiles(id) on delete set null;

create index idx_transactions_created_by on public.transactions using btree (created_by);

-- Transações antigas (antes do trigger, que bloqueia mudar created_by): em workspace de um único membro, só ele pode tê-las
-- criado (direto ou por importação/integração dele). Com vários membros não
-- há como saber — ficam sem autor.
update public.transactions t
set created_by = m.user_id
from (
  select workspace_id, min(user_id::text)::uuid as user_id
  from public.workspace_members
  group by workspace_id
  having count(*) = 1
) m
where m.workspace_id = t.workspace_id
  and t.created_by is null;

create or replace function public.set_transaction_created_by() returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if TG_OP = 'INSERT' then
    if auth.uid() is not null then
      NEW.created_by := auth.uid();
    end if;
  else
    NEW.created_by := OLD.created_by;
  end if;
  return NEW;
end;
$$;

create trigger trg_set_transaction_created_by
  before insert or update of created_by on public.transactions
  for each row execute function public.set_transaction_created_by();

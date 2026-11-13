-- Encerrar A receber com valor menor (fase 3 do reembolso de saúde): plano
-- que paga só parte (glosa) ou nega o pedido. Até aqui o a receber nunca
-- fechava — o que faltava ficava "a receber" pra sempre.
--
-- close_reason:
--   full        — recebido cobre o total (automático no recebimento)
--   partial     — recebeu parte e não vem mais nada; a diferença é glosa
--   written_off — não recebeu nada (pedido negado); o total é glosa
--   cancelled   — pedido cancelado/feito por engano; não conta como glosa
-- written_off_amount guarda a glosa no momento do encerramento.
--
-- A glosa NÃO vira lançamento: não é dinheiro que saiu da conta (a despesa
-- já foi lançada quando a dívida foi paga). É só registro/relatório.
--
-- Apagar a receita de um recebimento (cascata em receivable_payments) reabre
-- um a receber encerrado como full/partial: o valor recebido mudou e a
-- pessoa decide de novo.

alter table public.receivables
  add column close_reason text check (close_reason in ('full', 'partial', 'written_off', 'cancelled')),
  add column written_off_amount numeric(12, 2) not null default 0 check (written_off_amount >= 0),
  add column close_notes text,
  add constraint receivables_close_consistent check ((closed_at is null) = (close_reason is null));

-- Backfill: já 100% recebidos viram encerrados "full" (a tela já os mostrava
-- no histórico). Data = último recebimento.
update public.receivables r
set closed_at = coalesce(x.last_at::timestamptz, now()),
    close_reason = 'full'
from (
  select rp.receivable_id, sum(rp.amount) as received, max(rp.received_at) as last_at
  from public.receivable_payments rp
  group by rp.receivable_id
) x
where x.receivable_id = r.id
  and r.closed_at is null
  and x.received >= r.total_amount - 0.005;

-- Encerrados antes desta migration sem motivo (não deveria haver; garante o CHECK).
update public.receivables set close_reason = 'cancelled' where closed_at is not null and close_reason is null;

-- ─── Encerrar / reabrir ─────────────────────────────────────────────────────
create or replace function public.close_receivable(
  p_receivable_id uuid,
  p_cancel boolean default false,
  p_notes text default null
)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  rv public.receivables;
  v_received numeric;
  v_rest numeric;
  v_reason text;
begin
  select * into rv from public.receivables where id = p_receivable_id for update;
  if rv.id is null then
    raise exception 'A receber não encontrado';
  end if;
  if not public.finance_write_allowed(rv.workspace_id) then
    raise exception 'Access denied';
  end if;
  if rv.closed_at is not null then
    raise exception 'Esse a receber já está encerrado';
  end if;

  select coalesce(sum(amount), 0) into v_received from public.receivable_payments where receivable_id = rv.id;
  v_rest := greatest(round(rv.total_amount - v_received, 2), 0);

  v_reason := case
    when coalesce(p_cancel, false) then 'cancelled'
    when v_rest <= 0.005 then 'full'
    when v_received > 0 then 'partial'
    else 'written_off'
  end;

  update public.receivables
  set closed_at = now(),
      close_reason = v_reason,
      written_off_amount = case when v_reason in ('partial', 'written_off') then v_rest else 0 end,
      close_notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = rv.id;

  return v_reason;
end;
$$;

create or replace function public.reopen_receivable(p_receivable_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  rv public.receivables;
begin
  select * into rv from public.receivables where id = p_receivable_id for update;
  if rv.id is null then
    raise exception 'A receber não encontrado';
  end if;
  if not public.finance_write_allowed(rv.workspace_id) then
    raise exception 'Access denied';
  end if;
  update public.receivables
  set closed_at = null, close_reason = null, written_off_amount = 0, close_notes = null
  where id = rv.id;
end;
$$;

revoke all on function public.close_receivable(uuid, boolean, text) from public, anon;
revoke all on function public.reopen_receivable(uuid) from public, anon;
grant execute on function public.close_receivable(uuid, boolean, text) to authenticated, service_role;
grant execute on function public.reopen_receivable(uuid) to authenticated, service_role;

-- ─── Recebimento: recusa encerrado, fecha sozinho e "encerrar o resto" ──────
-- Mesma da 20260930040000_receivables + p_close_rest. Assinatura nova: a
-- antiga sai pra não ficar sobrecarga ambígua no PostgREST.
drop function if exists public.register_receivable_payment(uuid, uuid, numeric, date, text);

create or replace function public.register_receivable_payment(
  p_receivable_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_date date,
  p_notes text default null,
  p_close_rest boolean default false
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  rv public.receivables;
  v_category uuid;
  v_tx uuid;
  v_received numeric;
begin
  select * into rv from public.receivables where id = p_receivable_id for update;
  if rv.id is null then
    raise exception 'A receber não encontrado';
  end if;
  if not public.finance_write_allowed(rv.workspace_id) then
    raise exception 'Access denied';
  end if;
  if rv.closed_at is not null then
    raise exception 'Esse a receber está encerrado';
  end if;
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;
  if not exists (select 1 from public.accounts where id = p_account_id and workspace_id = rv.workspace_id) then
    raise exception 'Conta inválida';
  end if;

  select c.id into v_category
  from public.categories c
  join public.categories p on p.id = c.parent_id
  where c.workspace_id is null and c.type = 'income' and c.name = 'Reembolso' and p.name = 'Transferência'
  limit 1;

  insert into public.transactions (
    workspace_id, account_id, category_id, category_source, merchant_name, notes,
    amount, type, date, due_date, done, source
  ) values (
    rv.workspace_id, p_account_id, v_category, 'manual',
    'Reembolso · ' || rv.person || coalesce(' · ' || nullif(btrim(rv.description), ''), ''),
    nullif(btrim(coalesce(p_notes, '')), ''),
    round(p_amount, 2), 'income', p_date, p_date, true, 'manual'
  ) returning id into v_tx;

  insert into public.receivable_payments (workspace_id, receivable_id, transaction_id, amount, received_at)
  values (rv.workspace_id, rv.id, v_tx, round(p_amount, 2), p_date);

  -- Cobriu o total: encerra como recebido. Senão, se pediu, encerra o resto como glosa.
  select coalesce(sum(amount), 0) into v_received from public.receivable_payments where receivable_id = rv.id;
  if v_received >= rv.total_amount - 0.005 then
    update public.receivables
    set closed_at = now(), close_reason = 'full', written_off_amount = 0
    where id = rv.id;
  elsif coalesce(p_close_rest, false) then
    update public.receivables
    set closed_at = now(), close_reason = 'partial',
        written_off_amount = round(rv.total_amount - v_received, 2)
    where id = rv.id;
  end if;

  return v_tx;
end;
$$;

revoke all on function public.register_receivable_payment(uuid, uuid, numeric, date, text, boolean) from public, anon;
grant execute on function public.register_receivable_payment(uuid, uuid, numeric, date, text, boolean) to authenticated, service_role;

-- ─── Recebimento apagado reabre ─────────────────────────────────────────────
create or replace function public.receivable_payments_reopen_on_delete()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update public.receivables
  set closed_at = null, close_reason = null, written_off_amount = 0, close_notes = null
  where id = old.receivable_id
    and close_reason in ('full', 'partial');
  return old;
end;
$$;

revoke all on function public.receivable_payments_reopen_on_delete() from public, anon, authenticated;

create trigger receivable_payments_reopen_on_delete
  after delete on public.receivable_payments
  for each row execute function public.receivable_payments_reopen_on_delete();

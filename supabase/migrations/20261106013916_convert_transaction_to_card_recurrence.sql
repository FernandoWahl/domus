-- Mover lançamento de conta para o cartão já parcelado (ou como fixa mensal).
--
-- O "Mover para cartão" à vista continua sendo um UPDATE da mesma linha (feito
-- pelo modal). Parcelar precisa de N linhas — uma por fatura — criadas pelo
-- mesmo caminho da compra nova (create_recurrence). Esta função faz tudo numa
-- transação só:
--   1. valida que o lançamento é avulso, de conta, receita/despesa e não é
--      pagamento de fatura nem saldo inicial;
--   2. cria a série no cartão com create_recurrence(p);
--   3. repassa para a 1ª parcela tudo que apontava para o lançamento original
--      (notificação do "A conferir", pagamento do "A pagar", evento da agenda,
--      recebíveis…), descobrindo as FKs pelo catálogo — tabela nova que
--      referenciar transactions entra sozinha;
--   4. leva comprovante, OCR, descrição original e comentário do Cato para a
--      1ª parcela;
--   5. apaga o lançamento original.
-- Se qualquer passo falhar, nada fica gravado (nem as parcelas).

create or replace function public.convert_transaction_to_card_recurrence(p_transaction_id uuid, p jsonb)
returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  t public.transactions;
  v_category_name text;
  v_result jsonb;
  v_first uuid;
  fk record;
begin
  select * into t from public.transactions where id = p_transaction_id for update;
  if not found then
    raise exception 'Lançamento não encontrado';
  end if;
  if not public.is_workspace_member(t.workspace_id) then
    raise exception 'Access denied';
  end if;
  if (p->>'workspace_id')::uuid is distinct from t.workspace_id then
    raise exception 'Lançamento de outro espaço';
  end if;
  if t.type not in ('income', 'expense') then
    raise exception 'Só receita ou despesa pode ir para o cartão';
  end if;
  if t.account_id is null or t.credit_card_id is not null then
    raise exception 'O lançamento precisa estar em uma conta';
  end if;
  if t.recurrence_id is not null or t.installment_group_id is not null then
    raise exception 'Lançamento de série não pode ser movido';
  end if;
  if exists (select 1 from public.accounts a where a.initial_balance_transaction_id = t.id) then
    raise exception 'Saldo inicial não pode ser movido';
  end if;
  select c.name into v_category_name from public.categories c where c.id = t.category_id;
  if v_category_name in ('Pagamento Cartão', 'Pagamento Antecipado') then
    raise exception 'Pagamento de fatura não pode ser movido';
  end if;
  if nullif(p->>'credit_card_id', '') is null or nullif(p->>'account_id', '') is not null then
    raise exception 'Escolha o cartão de destino';
  end if;

  v_result := public.create_recurrence(p);
  v_first := (v_result->'transaction_ids'->>0)::uuid;
  if v_first is null then
    raise exception 'Nenhuma parcela criada';
  end if;

  -- Vínculos do original passam para a 1ª parcela (tags e transferências não:
  -- as tags vêm do formulário e transferência não chega aqui).
  for fk in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'
      and c.confrelid = 'public.transactions'::regclass
      and array_length(c.conkey, 1) = 1
      and c.conrelid not in ('public.transaction_tags'::regclass, 'public.transfers'::regclass,
                             'public.transactions'::regclass)
  loop
    execute format('update %s set %I = $1 where %I = $2', fk.tbl, fk.col, fk.col)
      using v_first, t.id;
  end loop;

  update public.transactions
  set receipt_url = coalesce(receipt_url, t.receipt_url),
      ocr_raw_data = coalesce(ocr_raw_data, t.ocr_raw_data),
      original_description = coalesce(original_description, t.original_description),
      cato_comment = coalesce(cato_comment, t.cato_comment),
      cato_comment_at = coalesce(cato_comment_at, t.cato_comment_at)
  where id = v_first;

  delete from public.transactions where id = t.id;

  return v_result || jsonb_build_object('removed_transaction_id', t.id);
end;
$$;

grant execute on function public.convert_transaction_to_card_recurrence(uuid, jsonb) to authenticated;

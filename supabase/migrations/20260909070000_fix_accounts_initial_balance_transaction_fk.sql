-- accounts.initial_balance_transaction_id não tinha FK — deletar a transação
-- de "Saldo Inicial" (ex: pelo Extrato) deixava o ponteiro órfão. upsert_account
-- então fazia UPDATE contra um id inexistente (0 linhas afetadas, sem erro) e
-- editar o saldo inicial parava de funcionar silenciosamente, tanto em
-- "Editar Conta" quanto em "Reajustar Saldo" (mesma RPC).
--
-- Antes de criar a FK, limpa ponteiros já órfãos (dado existente que violaria
-- a constraint); o front cria uma transação nova na próxima edição de saldo
-- inicial (branch de INSERT já existente em upsert_account).
-- Uma linha por vez (não um UPDATE multi-linha): o trigger
-- enforce_single_default_account faz UPDATE nas outras contas do workspace
-- quando is_default=true, e um UPDATE em lote tocando a conta padrão junto
-- com as demais no mesmo comando colide ("tuple to be updated was already
-- modified", SQLSTATE 27000).
do $$
declare
  v_account_id uuid;
begin
  for v_account_id in
    select id from accounts
    where initial_balance_transaction_id is not null
      and not exists (
        select 1 from transactions t where t.id = accounts.initial_balance_transaction_id
      )
  loop
    update accounts set initial_balance_transaction_id = null where id = v_account_id;
  end loop;
end $$;

alter table accounts
  add constraint accounts_initial_balance_transaction_id_fkey
  foreign key (initial_balance_transaction_id) references transactions(id) on delete set null;

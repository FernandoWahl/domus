-- =============================================================================
-- Simulação do bloqueio por PIN no servidor (migration 20261201130000)
-- =============================================================================
-- Cria um usuário de teste, age como ele (role authenticated + claims do JWT)
-- e confere: criar, conferir, tentativas erradas e travamento, trocar, PIN
-- fraco, opções, reset só com login recente, remover e que o hash não é
-- legível pelo app.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -v ON_ERROR_STOP=1 -f tests/sql/app_lock_pin_simulation.sql
-- =============================================================================

begin;

create temp table _ids as select gen_random_uuid() as uid, gen_random_uuid() as sid;
grant select on _ids to authenticated;

insert into auth.users (id, email, aud, role, instance_id)
select uid, '__sim_pin__@domus.dev', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000' from _ids;

-- Sessão "antiga" (entrou há 1 h): reset não deve passar.
insert into auth.sessions (id, user_id, created_at, updated_at)
select sid, uid, now() - interval '1 hour', now() from _ids;

select set_config('request.jwt.claims',
  json_build_object('sub', uid, 'role', 'authenticated', 'session_id', sid)::text, true) from _ids;
set local role authenticated;

do $$
declare
  r jsonb;
  i integer;
begin
  -- 1. Sem PIN ainda
  r := public.get_app_lock();
  assert (r ->> 'has_pin')::boolean = false, '1: começa sem PIN';
  assert (r ->> 'enabled')::boolean and (r ->> 'timeout_min')::int = 5, '1: padrão ligado, 5 min';

  -- 2. PIN fraco é recusado
  r := public.set_app_pin('111111');
  assert r ->> 'reason' = 'weak', '2: repetido é fraco';
  r := public.set_app_pin('123456');
  assert r ->> 'reason' = 'weak', '2: sequência é fraca';
  r := public.set_app_pin('12a456');
  assert r ->> 'reason' = 'weak', '2: só números';

  -- 3. Cria e confere
  r := public.set_app_pin('482915');
  assert (r ->> 'ok')::boolean, '3: cria o PIN';
  assert (public.get_app_lock() ->> 'has_pin')::boolean, '3: agora tem PIN';
  assert (public.verify_app_pin('482915') ->> 'ok')::boolean, '3: PIN certo passa';

  -- 4. Erros: 4 avisam quantas restam, o 5º trava ~30 s
  for i in 1..4 loop
    r := public.verify_app_pin('000001');
    assert r ->> 'reason' = 'wrong' and (r ->> 'attempts_left')::int = 5 - i, format('4: erro %s', i);
  end loop;
  r := public.verify_app_pin('000001');
  assert r ->> 'reason' = 'wait' and (r ->> 'lockout_ms')::bigint between 29000 and 30000, '4: 5º erro trava 30 s';
  -- travado: nem o PIN certo passa
  r := public.verify_app_pin('482915');
  assert r ->> 'reason' = 'wait', '4: travado recusa até o certo';
end $$;

-- 5. Destrava (simula o tempo passando) e confere a dobra do travamento
reset role;
update public.user_app_lock set locked_until = now() - interval '1 second' where user_id = (select uid from _ids);
set local role authenticated;

do $$
declare
  r jsonb;
  i integer;
begin
  for i in 1..5 loop r := public.verify_app_pin('000002'); end loop;
  assert r ->> 'reason' = 'wait' and (r ->> 'lockout_ms')::bigint between 59000 and 60000, '5: 2ª rodada trava 60 s';
end $$;

reset role;
update public.user_app_lock set locked_until = now() - interval '1 second', fail_count = 45 where user_id = (select uid from _ids);
set local role authenticated;

do $$
declare
  r jsonb;
  i integer;
begin
  for i in 1..5 loop r := public.verify_app_pin('000003'); end loop;
  assert (r ->> 'lockout_ms')::bigint between 299000 and 300000, '5: travamento não passa de 5 min';
end $$;

reset role;
update public.user_app_lock set locked_until = null, fail_count = 0 where user_id = (select uid from _ids);
set local role authenticated;

do $$
declare
  r jsonb;
begin
  -- 6. Trocar exige o atual
  r := public.set_app_pin('739204', '000000');
  assert r ->> 'reason' = 'wrong', '6: troca com PIN errado é recusada';
  r := public.set_app_pin('739204');
  assert r ->> 'reason' = 'wrong', '6: troca sem o atual é recusada';
  r := public.set_app_pin('739204', '482915');
  assert (r ->> 'ok')::boolean, '6: troca com o atual';
  assert (public.verify_app_pin('739204') ->> 'ok')::boolean, '6: vale o novo';
  assert not (public.verify_app_pin('482915') ->> 'ok')::boolean, '6: o antigo não vale mais';

  -- 7. Opções
  r := public.update_app_lock_config(p_timeout_min => 15, p_lock_on_open => true);
  assert (r ->> 'timeout_min')::int = 15 and (r ->> 'lock_on_open')::boolean and (r ->> 'enabled')::boolean, '7: muda só o pedido';
  r := public.update_app_lock_config(p_enabled => false);
  assert not (r ->> 'enabled')::boolean and (r ->> 'timeout_min')::int = 15, '7: desliga mantendo o tempo';
  begin
    perform public.update_app_lock_config(p_timeout_min => 7);
    assert false, '7: tempo inválido deveria falhar';
  exception when sqlstate '22023' then null;
  end;

  -- 8. Reset sem login recente é recusado
  r := public.reset_app_pin('615283');
  assert r ->> 'reason' = 'reauth', '8: sessão antiga não reseta';

  -- 9. O app não lê a tabela (o hash não sai do banco) nem chama as internas
  begin
    perform 1 from public.user_app_lock;
    assert false, '9: tabela não deveria ser legível';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.app_pin_store(auth.uid(), '615283');
    assert false, '9: app_pin_store não deveria ser chamável';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 10. Login recente: reset passa sem o PIN atual
reset role;
update auth.sessions set created_at = now() - interval '2 minutes' where id = (select sid from _ids);
set local role authenticated;

do $$
declare
  r jsonb;
begin
  r := public.reset_app_pin('615283');
  assert (r ->> 'ok')::boolean, '10: reset com login recente';
  assert (public.verify_app_pin('615283') ->> 'ok')::boolean, '10: vale o PIN do reset';

  -- 11. Remover exige o atual
  r := public.remove_app_pin('000000');
  assert not (r ->> 'ok')::boolean, '11: remover com PIN errado é recusado';
  r := public.remove_app_pin('615283');
  assert (r ->> 'ok')::boolean and not (public.get_app_lock() ->> 'has_pin')::boolean, '11: removido';
  assert not (public.get_app_lock() ->> 'enabled')::boolean, '11: opções continuam';
end $$;

reset role;
\echo 'app_lock_pin_simulation: OK'
rollback;

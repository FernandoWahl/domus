-- O aviso de limite do cartão (card_limit_warning, sino/Telegram/push) media o uso
-- só pela fatura ABERTA (e uma vez por fatura aberta). O limite é ocupado por tudo
-- que ainda não foi pago: faturas anteriores em aberto, a atual e as futuras. Esta
-- migration troca só o bloco g) de generate_notifications() pela regra certa.
--
-- Em vez de recopiar a função inteira (centenas de linhas, que já foi redefinida
-- várias vezes), troca o bloco sobre a definição vigente no banco; se o bloco
-- antigo não estiver lá (a função mudou), falha em vez de aplicar errado.

do $migration$
declare
  v_old constant text := $old$    -- g) card_limit_warning
    if enabled_card_limit_warning then
      for card in select c.*, i.id as invoice_id, i.total_amount, i.month as inv_month, i.year as inv_year
                  from public.credit_cards c join public.invoices i on i.credit_card_id = c.id and i.status = 'open'
                  where c.workspace_id = ws.id and not c.archived and c.limit_amount > 0
      loop
        v_pct := (card.total_amount / card.limit_amount) * 100;
        if v_pct >= threshold_card then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'card_limit_warning', 'credit_card', card.id, 'threshold_' || card.inv_year || '_' || card.inv_month,
                  card.name || ' passou de ' || threshold_card || '% do limite', round(v_pct) || '% usado', 'warning',
                  jsonb_build_object('pct', round(v_pct), 'card_name', card.name))
          on conflict do nothing;
        end if;
        if v_pct >= 100 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'card_limit_warning', 'credit_card', card.id, 'exceeded_' || card.inv_year || '_' || card.inv_month,
                  card.name || ' estourou o limite', round(v_pct) || '% usado', 'critical',
                  jsonb_build_object('pct', round(v_pct), 'card_name', card.name))
          on conflict do nothing;
        end if;
      end loop;
    end if;

$old$;
  v_new constant text := $new$    -- g) card_limit_warning
    -- Uso do limite = tudo que ainda não foi pago no cartão (faturas anteriores em
    -- aberto/fechadas, a atual e as futuras), a mesma regra do "Livre" das telas.
    -- Uma checagem por cartão (antes era por fatura aberta, somando só aquela) e o
    -- aviso vale 1x por mês e por nível. Cartão de benefício não tem limite.
    if enabled_card_limit_warning then
      for card in select c.id, c.name, c.limit_amount,
                         coalesce(sum(greatest(i.total_amount, 0)) filter (where i.status in ('open', 'closed')), 0) as used_amount
                  from public.credit_cards c
                  left join public.invoices i on i.credit_card_id = c.id
                  where c.workspace_id = ws.id and not c.archived and c.limit_amount > 0
                    and c.card_type is distinct from 'benefit'
                  group by c.id, c.name, c.limit_amount
      loop
        v_pct := (card.used_amount / card.limit_amount) * 100;
        if v_pct >= threshold_card then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'card_limit_warning', 'credit_card', card.id, 'threshold_' || to_char(current_date, 'YYYY_MM'),
                  card.name || ' passou de ' || threshold_card || '% do limite', round(v_pct) || '% usado', 'warning',
                  jsonb_build_object('pct', round(v_pct), 'card_name', card.name))
          on conflict do nothing;
        end if;
        if v_pct >= 100 then
          insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
          values (ws.id, 'card_limit_warning', 'credit_card', card.id, 'exceeded_' || to_char(current_date, 'YYYY_MM'),
                  card.name || ' estourou o limite', round(v_pct) || '% usado', 'critical',
                  jsonb_build_object('pct', round(v_pct), 'card_name', card.name))
          on conflict do nothing;
        end if;
      end loop;
    end if;

$new$;
  v_def text;
begin
  v_def := pg_get_functiondef('public.generate_notifications()'::regprocedure);
  if position(v_old in v_def) = 0 then
    raise exception 'generate_notifications: bloco "g) card_limit_warning" não encontrado; a função mudou, ajuste esta migration';
  end if;
  execute replace(v_def, v_old, v_new);
end
$migration$;

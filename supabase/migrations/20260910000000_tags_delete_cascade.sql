-- Excluir uma tag ainda em uso era bloqueado (ON DELETE RESTRICT) — o front
-- também tinha uma checagem própria replicando esse bloqueio. Pedido do
-- produto: excluir a tag deve apenas desassociá-la das transações (não
-- impedir a exclusão nem apagar as transações).
alter table public.transaction_tags
  drop constraint transaction_tags_tag_id_fkey,
  add constraint transaction_tags_tag_id_fkey
    foreign key (tag_id) references public.tags(id) on delete cascade;

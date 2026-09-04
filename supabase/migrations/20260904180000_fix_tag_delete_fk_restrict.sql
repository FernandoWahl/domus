-- Fix bug 4: "não pode excluir tag em uso" só existia como checagem no
-- client (Tags.vue) — a FK real (transaction_tags_tag_id_fkey) era
-- ON DELETE CASCADE, não RESTRICT. Um DELETE direto via REST/script (fora do
-- fluxo normal da UI) apagava a tag e o vínculo em cascata sem erro nenhum.
-- Não era falha de segurança (mesmo workspace/dono), só falta de defesa em
-- profundidade. O client já verifica uso antes de deletar (não muda
-- comportamento normal), isso é só a rede de segurança do banco.
alter table "public"."transaction_tags" drop constraint "transaction_tags_tag_id_fkey";

alter table "public"."transaction_tags" add constraint "transaction_tags_tag_id_fkey"
    foreign key ("tag_id") references "public"."tags"("id") on delete restrict;

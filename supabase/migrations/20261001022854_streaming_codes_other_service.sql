-- Email que chega no endereço de encaminhamento mas não bate com nenhum
-- domínio conhecido (ex: confirmação "Adicionar um endereço de
-- encaminhamento" do próprio Gmail, remetente forwarding-noreply@google.com)
-- antes era só logado e descartado — o dono da conta não tinha onde ver o
-- link de confirmação sem pedir pra olhar log de Worker. Agora, se der pra
-- achar um código/link no corpo mesmo sem reconhecer o serviço, grava como
-- service='other' (com from_address pra dar contexto) — só aparece na tela
-- de Configurações (pro dono resolver o setup), nunca na tela de Casa nem
-- pro link público do amigo.

alter table "public"."streaming_codes" drop constraint "streaming_codes_service_check";
alter table "public"."streaming_codes" add constraint "streaming_codes_service_check"
  check (service in ('netflix', 'disney', 'prime', 'hbomax', 'other'));

alter table "public"."streaming_codes" add column "from_address" text;

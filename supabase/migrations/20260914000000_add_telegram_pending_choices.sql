-- Suporte a botões de escolha (render_choices) no Telegram: mesmo padrão de
-- pending_action/pending_action_expires_at já existente (TTL curto, guarda
-- estado entre 1 mensagem e a próxima já que o Telegram é stateless). O
-- botão manda só um índice via callback_data (limite de 64 bytes da API do
-- Telegram não comporta o texto completo da opção com segurança), então o
-- texto real de cada opção fica guardado aqui até o clique.
alter table channel_links
  add column if not exists pending_choices jsonb,
  add column if not exists pending_choices_expires_at timestamptz;

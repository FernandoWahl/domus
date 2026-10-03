-- Identifica o chat de cada vínculo do Telegram (grupo x conversa pessoal) na tela
-- de configurações. Preenchido no pareamento e atualizado a cada mensagem.
alter table channel_links
  add column if not exists chat_type text,
  add column if not exists chat_title text;

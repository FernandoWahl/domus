alter table "public"."chat_messages"
  add column "ui_blocks" jsonb,
  add column "pending_action" jsonb;

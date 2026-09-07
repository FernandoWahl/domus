alter table "public"."accounts" add column "archived" boolean not null default false;
alter table "public"."accounts" add column "archived_at" timestamptz;
alter table "public"."credit_cards" add column "archived" boolean not null default false;
alter table "public"."credit_cards" add column "archived_at" timestamptz;

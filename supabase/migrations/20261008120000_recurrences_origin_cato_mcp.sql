-- Parcelamento criado pelo Cato (chat/Telegram) e pelo MCP falhava com
-- "recurrences_origin_check": o handler create_installment_purchase
-- (_shared/cato-core.ts) grava recurrences.origin = 'cato' | 'mcp', mas o check
-- só aceitava 'manual', 'import' e 'invoice_plan'. Mesmo padrão já aplicado em
-- categorization_rules.origin (20260928010000_mcp_tokens.sql).
alter table public.recurrences
  drop constraint if exists recurrences_origin_check;

alter table public.recurrences
  add constraint recurrences_origin_check
  check (origin in ('manual', 'import', 'invoice_plan', 'cato', 'mcp'));

-- Provedor de IA escolhível por workspace: OpenRouter (padrão do Domus) ou um
-- 9Router do próprio usuário (proxy OpenAI-compatível, github.com/decolua/9router),
-- com modelo por tipo de tarefa.
--
-- Mesmo padrão de openrouter_credentials: RLS ligado sem policy (o browser não
-- lê nada daqui) — leitura/escrita só pela edge function ai-provider-settings
-- com service role. A chave do 9Router fica no Supabase Vault (router_secret_id).

create table public.ai_provider_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  provider text not null default 'openrouter',
  router_base_url text,
  router_secret_id uuid,
  -- { "classification": "<modelo ou combo>", "short_text": …, "chat": …, "search": … }
  -- chave ausente/null = "Padrão do Domus" (OpenRouter com os modelos do código).
  task_models jsonb not null default '{}'::jsonb,
  fallback_to_openrouter boolean not null default true,
  -- Última lista vinda de GET /v1/models (id, owned_by) — mostra modelos que sumiram.
  models_snapshot jsonb,
  models_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_provider_settings_provider_check check (provider in ('openrouter', '9router'))
);

alter table public.ai_provider_settings enable row level security;

-- Uso de IA por provedor: OpenRouter informa custo real; 9Router só tokens.
alter table public.ai_usage_log
  add column provider text not null default 'openrouter';

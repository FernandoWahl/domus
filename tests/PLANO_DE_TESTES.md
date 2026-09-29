# Plano de Testes — Domus

Inventário do que está de fato desenvolvido (não é o roadmap do produto, é o que já existe pra testar) + plano de cobertura por componente. Objetivo: sair de "21 testes em auth" pra cobertura de todas as telas com dado real.

## Como ler este documento

- **Status**: `✅ testado` (já tem `.robot`), `🟡 parcial` (RLS genérico cobre mas não o fluxo específico), `⬜ pendente`.
- **P0/P1/P2**: prioridade de execução. P0 = mexe com dinheiro ou segurança direta, quebra é grave. P1 = funcionalidade central mas menos arriscada. P2 = telas auxiliares/config.
- Views do template TailAdmin sem lógica de negócio (Charts demo, UiElements, Forms demo, Tables demo, Calendar, BasicPage) **ficam de fora** — não são feature do Domus, são showcase do template.

---

## 1. Inventário — o que está desenvolvido

| Área | View | Rotas | Tabelas/RPCs usados | Status |
|---|---|---|---|---|
| Auth | Signin.vue | `/signin` | `auth.signInWithPassword` | ✅ testado |
| Auth | Signup.vue | `/signup` | `auth.signUp`, trigger `handle_new_user` | ✅ testado |
| Auth | ResetPassword.vue | `/reset-password` | `auth.resetPasswordForEmail` | ✅ testado |
| Auth | UpdatePassword.vue | `/update-password` | `auth.updateUser` | ✅ testado |
| Auth | Invite.vue | `/invite` | `auth.updateUser` + `manage-members` (aceitar convite) | ✅ testado |
| Workspace | MySpaces.vue | `/settings/my-spaces` | `workspaces`, `workspace_members` | ✅ testado |
| Workspace | Members.vue | `/settings/members` | edge function `manage-members` | ✅ testado |
| Financeiro | Accounts.vue | `/accounts`, `/accounts/:id/edit`, `/accounts/:id/view` | `accounts`, `institutions`, `transactions`, RPC `upsert_account`, `get_balances_for_month` | ✅ testado |
| Financeiro | CreditCards.vue | `/credit-cards`, `/credit-cards/new`, `/credit-cards/edit/:id` | `credit_cards`, `accounts`, `institutions`, RPC `create_credit_card_complete` | ✅ testado |
| Financeiro | Invoices.vue | `/credit-cards/:id/invoices` | `credit_cards`, `invoices` | ✅ testado |
| Financeiro | Transactions.vue | `/transactions/income\|expense\|transfer` | `transactions` | ✅ testado (API) / 🟡 UI instável |
| Financeiro | Statement.vue | `/transactions/statement`, `/accounts/:id/transactions/statement` | `transactions`, RPC `get_balance_before_date` | ✅ testado |
| Financeiro | Subscriptions.vue | `/subscriptions` | `subscriptions`, `accounts`, `credit_cards`, `categories` | ✅ testado (API) |
| Financeiro | Planning.vue | `/planning` | nenhum (tela estática/stub) | ⬜ N/A — sem lógica |
| Organização | Categories.vue | `/categories`, `/categories/new`, `/categories/edit/:id` | `categories`, RPC `get_monthly_category_spending` | ✅ testado |
| Organização | Tags.vue | `/tags`, `/tags/new`, `/tags/edit/:id` | `tags`, `transaction_tags` | ✅ testado |
| Config | Institutions.vue | `/settings/institutions` | `institutions` | ✅ testado |
| Config | UserProfile.vue (Settings) | `/settings/user-profile` | `profiles` (via `useProfile`), `auth.signInWithPassword` + `auth.updateUser` (troca de senha) | ✅ testado |
| Config | Preferences.vue | `/settings/preferences` | nenhuma chamada encontrada | ⬜ N/A — stub |
| Dashboard | Dashboard.vue | `/dashboard` | nenhuma chamada encontrada | ⬜ N/A — stub |
| Cato | Chat.vue | `/chat` | edge functions `chat` (mensagem + histórico) e `learn-memory` (background) | ✅ testado |

**Resumo**: 14 telas com lógica real de negócio, todas testadas. 3 telas são stub genuíno hoje (Dashboard, Planning, Preferences — só `ref` do Vue, zero import de lógica).

**Correções ao levantamento original** (2 erros de classificação, ambos achados ao reconferir por pedido direto):
- `Settings/UserProfile.vue`: marcado errado como stub — a página em si não chama Supabase, mas o componente filho `ProfileCard.vue` que ela renderiza tem lógica real (editar nome, trocar senha). Testado agora (2.12).
- `Overview/Chat.vue`: marcado errado como "edge function existe mas não conectada" — na verdade ESTÁ conectada (`fetch` direto pras functions `chat`/`learn-memory`, histórico de conversa, memória em background). Testado depois que uma `OPENROUTER_API_KEY` real foi configurada em `supabase/functions/.env` (fora do git — não é repo git ainda, e mesmo assim `.env` tá no `.gitignore`).

Lição pros dois: página que só importa componentes filhos, ou grep que só procura `.from(`/`.rpc(` sem incluir `fetch(`, pode esconder lógica real — vale sempre checar filhos e todos os padrões de chamada antes de marcar algo como N/A.

---

## 2. Plano por componente (ordem de execução sugerida)

### P0 — Dinheiro e segurança direta

#### 2.1 Accounts (`/accounts`) — ✅ concluído
- Testes: `tests/ui/accounts.robot` (4) + `tests/api/accounts_api.robot` (4).
- **Bug real encontrado e CORRIGIDO nesta rodada**: `Accounts.vue` tinha um `watch(..., {immediate:true})` chamando `syncModalsWithRoute` no setup, que referenciava `resetModal`/`handleFillEditModal` — `const`s declarados ~150 linhas depois no mesmo `<script setup>`. Em SPA navigation funcionava (script já totalmente executado), mas em **hard reload direto de `/accounts/new` ou `/accounts/:id/edit`** (refresh, link direto, bookmark) o TDZ do JS derrubava a página inteira em branco (`ReferenceError: Cannot access 'resetModal' before initialization`). Corrigido movendo o registro do watch pra depois das declarações das funções.
- **Vulnerabilidade confirmada** (mesma classe do `get_balance_before_date`): `upsert_account` é `SECURITY DEFINER` sem checar `is_workspace_member`/`is_member_of` — usuário A cria conta dentro do workspace de B só passando `p_workspace_id` alheio. Documentado originalmente em `[VULNERABILIDADE CONHECIDA] Upsert Account Aceita Workspace Alheio` — **corrigido em 04/09** (migration `20260904160000`), teste virou regressão. Ver `tests/PLANO_RLS_SEGURANCA.md`.
- Cobertura: criar/editar/excluir conta, trigger `enforce_single_default_account`, transação de saldo inicial (criação + reuso na edição, sem duplicar), `get_balances_for_month` (matemática de saldo mensal).

#### 2.2 CreditCards (`/credit-cards`) — ✅ concluído
- Testes: `tests/ui/credit_cards.robot` (5) + `tests/api/credit_cards_api.robot` (4).
- Cobertura: criar cartão estático e com fechamento dinâmico, marcar como principal (trigger `enforce_single_main_card`), editar, excluir, fatura inicial criada com `total_amount` correto, idempotência de `get_or_create_invoice_for_card` (não duplica fatura no mesmo período).
- **Não testado o cálculo exato de `due_date`** (estático vs dinâmico com ajuste de dia útil) — a função usa `current_date` internamente (não é parametrizável), o que tornaria o assert dependente do dia em que o teste roda; ficou como gap conhecido, dá pra cobrir depois com um teste de unidade SQL isolado (chamar a função com datas fixas via `psql`/`execute_sql`, fora do fluxo via REST).
- **Vulnerabilidade confirmada** (mesma classe de `upsert_account`): `create_credit_card_complete` é `SECURITY DEFINER` sem checar membership — usuário cria cartão+fatura em workspace alheio. Documentado originalmente em `[VULNERABILIDADE CONHECIDA]` no `credit_cards_api.robot` — **corrigido em 04/09** (migration `20260904160000`), teste virou regressão. Ver `tests/PLANO_RLS_SEGURANCA.md`.

#### 2.3 Invoices (`/credit-cards/:id/invoices`) — ✅ concluído
- Testes: `tests/ui/invoices.robot` (2) — tela é só leitura (listar + filtrar), criação de fatura já coberta indiretamente via `create_credit_card_complete` (2.2).
- Cobertura: link profundo direto (hard reload) lista a fatura criada automaticamente com total correto; filtro de status funciona.
- **Achado novo, CORRIGIDO em 04/09**: botão "Ver Transações" de cada fatura era um **stub morto** — `viewTransactions()` só fazia `console.log`. Fix: modal simples em `Invoices.vue` listando as transações da fatura (`eq('invoice_id', invoice.id)`). Não roteou pra `Transactions.vue` de propósito — aquela tela filtra por mês do calendário e exclui transações de cartão (`account_id IS NOT NULL`), incompatível com "ver tudo desta fatura".
- **Regressão conhecida (não corrigida)**: `invoices.total_amount` não é recalculado automaticamente quando uma transação nova entra na fatura (dívida técnica já documentada em `docs/06-status-e-pendencias.md`).

#### 2.4 Transactions (`/transactions/income|expense|transfer`) — ✅ concluído (API sólido, UI parcial)
- Testes: `tests/api/transactions_api.robot` (4, sólido) + `tests/ui/transactions.robot` (2, **instável** — ver nota).
- **Bug real encontrado e CORRIGIDO**: campo "Descrição" do `TransactionModal` tinha `required` fixo no HTML mesmo a lógica JS tratando como opcional pra transferências (fallback `'Transferência'`). Validação nativa do browser bloqueava o submit ANTES do JS rodar — usuário nunca conseguia criar uma transferência sem digitar descrição, apesar do código claramente ter sido feito pra permitir. Corrigido: `required` virou `:required="form.type !== 'transfer'"`.
- **Vulnerabilidade NOVA confirmada** (classe diferente das já documentadas): a RLS de INSERT em `transactions` só confere que o usuário é membro do `workspace_id` enviado — **nunca confere que `account_id`/`credit_card_id` pertence a esse mesmo workspace**. `create_transfer` (SECURITY INVOKER, sem checagem própria) expôs isso: usuário A grava transação com `account_id` de OUTRO workspace só usando o próprio `workspace_id` válido. Documentado originalmente em `[VULNERABILIDADE CONHECIDA]` no `transactions_api.robot` — **corrigido em 04/09** (migration `20260904160000`, policy de INSERT agora valida a FK), teste virou regressão. Ver `tests/PLANO_RLS_SEGURANCA.md`.
- **Achado sem UI, IMPLEMENTADO em 04/09**: `create_installment_transaction` (parcelamento) existia e funcionava corretamente no banco (testado direto via RPC — resto da divisão vai pra 1ª parcela, datas avançam mês a mês), mas não tinha nenhum ponto de chamada na UI. Fix: campo "Parcelas" novo no `TransactionModal`, visível só pra despesa via conta bancária (a RPC não suporta cartão — só recebe `p_account_id`). Quando `installments > 1`, o submit chama a RPC em vez do insert normal; tags selecionadas são replicadas pra todas as parcelas geradas (a RPC não suporta isso nativamente). _Depois substituída por `create_recurrence` (tipo `installment`); a função antiga foi removida em 29/09/2026 (migration `20260929020000`)._
- **Achado sem UI, CORRIGIDO em 04/09**: o FAB "Nova Transação" (`/transactions/*`) era um placeholder morto (sem `@click`) — criação de transação só existia via FAB de `/accounts`. Fix: FAB agora abre o mesmo `TransactionModal`, com `initial-type` derivado da rota atual (income/expense/transfer).
- **Instabilidade de teste documentada**: os 2 testes de UI (`transactions.robot`) usam dropdowns de busca customizados que se provaram não confiáveis em Chromium headless mesmo após mitigação (mousedown via JS direto). Passam boa parte das vezes isoladamente, falham com frequência quando os 2 rodam juntos — causa raiz não fechada apesar de investigação extensa (não parece ser bug de produto: a lógica em si foi validada exaustivamente correta via API). Rodar isolado com `--test` antes de assumir regressão.

#### Statement (`/transactions/statement`, `/accounts/:id/transactions/statement`) — ✅ concluído
- Teste: `tests/ui/statement.robot` (2, dado semeado via API — estável).
- Cobertura: saldo de meses anteriores (`get_balance_before_date` via UI) e saldo total do período batendo com a matemática esperada (saldo inicial + receita − despesa); acumulação de saldo entre um mês anterior (transações de ~32 dias atrás) e o mês corrente, com o saldo final da UI cruzado contra a RPC `get_balances_for_month` (a mesma usada por `Accounts.vue`) pra confirmar que Extrato e Contas nunca divergem pro mesmo conjunto de transações.

#### 2.5 Subscriptions (`/subscriptions`) — ✅ concluído (API + smoke UI)
- Testes: `tests/api/subscriptions_api.robot` (4).
- Cobertura: `process_subscriptions()` gera transação de despesa correta e avança `next_due_date` pelo período certo (mensal/anual/semanal); não processa assinatura com vencimento futuro; `SECURITY INVOKER` confirmado seguro (usuário A rodando a função não toca assinatura de B, RLS filtra corretamente — diferente da classe de vulnerabilidade achada em `upsert_account`/`create_credit_card_complete`).
- **Confirma gap já conhecido**: sem cron agendando `process_subscriptions()` (só existe o de `cleanup-chat`) — cada chamada avança só 1 período por vez; se nunca for chamada, assinaturas nunca geram transação sozinhas.
- Não fiz UI completa de criação (formulário usa os mesmos dropdowns `@mousedown` frágeis de `TransactionModal`/`CreditCards`) — só smoke de tela vazia. Lógica de negócio real já validada de forma robusta via API.

### P1 — Organização e workspace

#### 2.6 Categories (`/categories`) — ✅ concluído
- Testes: `tests/ui/categories.robot` (2) + `tests/api/categories_api.robot` (4).
- Cobertura: regressão do bug de categorias globais (fix confirmado — categorias com `workspace_id IS NULL` aparecem pra workspace novo), criação de subcategoria sob categoria global, `get_monthly_category_spending` checa membership corretamente (rejeita workspace alheio — diferente de `upsert_account`), RLS bloqueia edição/exclusão de categoria global por usuário comum.
- **BUG CONFIRMADO (novo, sério), CORRIGIDO em 04/09**: `monthly_category_spending` é `MATERIALIZED VIEW ... WITH DATA` — populada uma única vez na criação do banco (vazio) e **nunca mais atualizada** (nenhum trigger ou cron fazia `REFRESH`). "Gasto por categoria" em `Categories.vue` mostrava R$ 0,00 pra SEMPRE. Fix (migration `20260904170000`): trigger `AFTER INSERT/UPDATE/DELETE` em `transactions` (statement-level) chamando `REFRESH MATERIALIZED VIEW CONCURRENTLY`. **Achado extra ao corrigir**: mesmo com refresh funcionando, a view atribuía o gasto ao `workspace_id` da CATEGORIA (sempre `NULL` pra categoria global, o caso comum — quase todas do seed são globais), não da TRANSAÇÃO — corrigido junto (view reescrita agrupando por `transactions.workspace_id`; índice único mudou de `(category_id, month)` pra `(category_id, workspace_id, month)`).

#### 2.7 Tags (`/tags`) — ✅ concluído
- Testes: `tests/ui/tags.robot` (4) + `tests/api/tags_api.robot` (3).
- **Bug real encontrado e CORRIGIDO (grave — feature 100% quebrada)**: `deleteTag()` fazia `.from('transaction_tags').select('id')` pra checar se a tag estava em uso — mas `transaction_tags` tem PK composta (`transaction_id`, `tag_id`), **sem coluna `id`**. Toda tentativa de excluir QUALQUER tag, de QUALQUER usuário, sempre falhava com erro Postgres 42703 (silencioso — só toast genérico "Erro ao excluir tag"). Corrigido pra `select('tag_id')`.
- **Bug real encontrado e CORRIGIDO (mesma família do achado em Accounts.vue)**: watcher de rota (`watch(() => route.path, ...)`) sem `{ immediate: true }` — `/tags/new` e `/tags/edit/:id` via reload direto/link/bookmark nunca abriam o modal (só funcionava navegando pela SPA). Corrigido.
- **Gap documentado, CORRIGIDO em 04/09**: bloqueio de "não pode excluir tag em uso" existia só no client — a FK real (`transaction_tags_tag_id_fkey`) era `ON DELETE CASCADE`, não `RESTRICT`. Fix (migration `20260904180000`): constraint agora é `ON DELETE RESTRICT` — DELETE direto numa tag em uso falha por violação de FK.

#### 2.8 MySpaces (`/settings/my-spaces`) — ✅ concluído
- Testes: `tests/ui/my_spaces.robot` (4) + `tests/api/my_spaces_api.robot` (3).
- **Bug real encontrado e CORRIGIDO (grave, cross-tela)**: o trigger `handle_new_workspace_owner()` dava role `'admin'` pro dono do workspace — resquício de um fix anterior nesta mesma sessão que resolveu um sintoma (RLS bloqueava o dono de editar o próprio workspace) só que com o valor errado. Consequência: `MySpaces.vue` checa `user_role === 'owner'` em 3 lugares (contador "N/3 espaços próprios" sempre mostrava **0**, botões "Editar espaço"/"Excluir espaço" nunca apareciam pro dono) e `Members.vue` inteiro depende de uma hierarquia `owner > admin > member > viewer` pra decidir quem pode promover/remover quem — com o dono classificado como mero `admin`, essa hierarquia desmoronava (dono perdia poderes exclusivos de owner). Corrigido em 2 pontos: trigger volta a inserir `role='owner'`; RLS `"Editar workspaces (Admin)"` passou a aceitar `role in ('owner','admin')` (antes só `'admin'` exato) — mantém admin conseguindo editar configurações (como o próprio texto do Members.vue promete) sem perder a distinção owner/admin em nenhum outro lugar.
- Cobertura: contador de workspaces próprios, criar workspace, trocar workspace ativo, excluir workspace não-atual, limite de 3 (trigger `check_workspace_limit`), bloqueio de apagar o último (trigger `prevent_delete_last_workspace`).

#### 2.9 Members (`/settings/members`) — ✅ concluído
- Testes: `tests/api/members_api.robot` (5) + `tests/ui/members.robot` (1, smoke).
- Cobertura: `list` retorna membership correta, `invite` adiciona usuário existente ao workspace, `remove` bloqueia membro comum removendo outro (403) mas permite auto-remoção ("sair do espaço"), checagem de permissão está no código da function (confirmado lendo `manage-members/index.ts` — `['owner','admin'].includes(role)`), não na RLS (a function usa `service_role`).
- **BUG CONFIRMADO (grave, "nunca funciona pra ninguém"), CORRIGIDO em 04/09**: `updateMemberRole()` em `Members.vue` fazia `UPDATE` direto em `workspace_members` pelo client — a RLS dessa tabela (`workspace_members_update`) exige `auth.role() = 'service_role'`. Fix: action `update_role` nova na edge function `manage-members` (reusa a checagem owner/admin já existente) + `Members.vue` trocado pra chamar essa action. Bloqueia também alterar o papel do próprio `owner` (regra de negócio nova — só existe 1 por workspace).
- **BUG GÊMEO ACHADO CORRIGINDO O ANTERIOR (mesma classe, nunca documentado)**: `fetchMembers()` fazia `SELECT` direto em `workspace_members` pra montar a lista de membros — mas a RLS de SELECT nessa tabela só deixa cada usuário ver a PRÓPRIA linha. Resultado: a tela de Membros **nunca mostrava ninguém além de quem tava logado**, silenciosamente (a `action=list` da edge function até retornava a lista completa, mas só era usada pra "auth_data", descartada como fonte principal). Fix: `fetchMembers()` reescrito pra usar só a `action=list` (agora retorna `role`/`joined_at` também) como fonte da lista.
- **BUG GÊMEO #2 (mesma classe)**: `removeMember()` (botão de remover OUTRO membro) fazia `DELETE` direto em `workspace_members` — mesma RLS bloqueando (`workspace_members_delete` também exige `service_role`). `leaveWorkspace()` (sair do próprio espaço) já usava a action `remove` corretamente; só o botão de remover terceiros estava quebrado. Fix: trocado pra chamar a mesma action `remove` da edge function.
- **Achado colateral valioso**: a RLS `workspace_members_select` só deixa cada usuário ver a PRÓPRIA linha (`user_id = auth.uid()`) — mesmo o owner não enxerga a linha de outro membro numa query direta. A tela sempre usa a action `list` da edge function (que roda com `service_role`) pra montar a lista completa. Testes que tentassem verificar via SELECT direto dariam falso-negativo/falso-positivo — corrigido durante a escrita dos testes, documentado como padrão a seguir em testes futuros dessa tabela.

### P2 — Configuração auxiliar

#### 2.10 Institutions (`/settings/institutions`) — ✅ concluído
- Testes: `tests/ui/institutions.robot` (4) + `tests/api/institutions_api.robot` (2).
- Cobertura: lista as instituições seedadas, criar/editar/excluir instituição (usando entidade própria de teste, sem mexer no seed real).
- **Achado**: não existe busca/filtro nesta tela (o plano original assumia que existiria) — lista é sempre completa, sem paginação nem busca.
- **VULNERABILIDADE CONFIRMADA (como suspeitado), CORRIGIDA em 04/09**: as 4 policies de `institutions` só checavam `auth.role() = 'authenticated'` — qualquer usuário comum, de qualquer workspace, editava/apagava QUALQUER instituição do catálogo global compartilhado. Fix: coluna `created_by` nova (o catálogo não tem `workspace_id` — é 100% global), escrita restrita ao dono, seed original congelado. Ver `tests/PLANO_RLS_SEGURANCA.md`.
- **VULNERABILIDADE NOVA CONFIRMADA (XSS armazenado), CORRIGIDA em 04/09**: `Institutions.vue` renderizava o SVG colado via `v-html="modal.form.svg"` no preview do modal sem sanitização. Fix: `DOMPurify.sanitize()` antes do `v-html`. O backend continua sem sanitizar o storage (defesa é no render, documentado no teste) — combinado com o fix de `created_by` acima, reduz bastante o alcance de um payload plantado.

#### 2.11 Auth — telas que faltaram na primeira rodada — ✅ concluído
- Testes: `tests/ui/reset_password.robot` (2) + `tests/ui/invite.robot` (2).
- Cobertura ResetPassword+UpdatePassword: pedir link → chega no Mailpit → segue o link → define senha nova → login com senha ANTIGA falha → login com senha NOVA funciona (ponta a ponta real).
- **Achado (não é bug)**: `UpdatePassword.vue` lê `access_token`/`refresh_token` de `window.location.search` (query params) no `onMounted` — mas o GoTrue manda esses tokens no HASH da URL (`#access_token=...`), não em query string. Esse trecho é código morto na prática; o fluxo funciona mesmo assim porque o `supabase-js` já processa o hash sozinho por padrão (`detectSessionInUrl`). Confirmado via teste ponta a ponta real — sem risco, só limpeza de código merecida.
- **Achado (não é bug)**: depois de trocar a senha, o código faz `router.push('/signin?success=password-updated')` pra mostrar uma mensagem de sucesso — mas nesse momento a sessão de recovery já é uma sessão válida, e o guard global de rota redireciona usuário autenticado tentando acessar `/signin` direto pra `/dashboard`. A mensagem de sucesso em `Signin.vue` nunca é vista (código morto), mas o resultado funcional é bom (usuário cai logado, com a senha nova já valendo).
- Cobertura Invite: acesso não-autenticado redireciona pro `/signin`; fluxo completo de convite de usuário NOVO (via `manage-members` action=invite) — email chega no Mailpit, aceitar convite com nome+senha, confirma que virou membro do workspace (usa a action `list` da mesma edge function pra verificar, não SELECT direto — ver nota sobre RLS de `workspace_members` na seção de Members).
- **Achado de config**: `site_url` em `config.toml` ainda aponta pra porta órfã `5173` (não é a porta real do dev server, `5174`) — só não quebra nada porque `additional_redirect_urls` já inclui `5174` e cobre os fluxos reais (disparados pelo browser, que manda `Origin` correto). Só afeta fallbacks sem `Origin`/`redirectTo` explícito. Vale corrigir `site_url` por higiene, não é urgente.

#### 2.13 Chat (`/chat`) — ✅ concluído (vulnerabilidade CORRIGIDA)
- Testes: `tests/api/chat_api.robot` (3 — propositalmente poucos, cada um custa uma chamada real de LLM via OpenRouter).
- Cobertura: membro do próprio workspace conversa com o Cato e recebe resposta real (confirma toda a pipeline: RAG, embedding, prompt, `chat_conversations`/`chat_messages`); regressão da vulnerabilidade em `chat`; regressão da mesma vulnerabilidade em `learn-memory`.
- **VULNERABILIDADE CRÍTICA — a mais grave desta sessão inteira — CORRIGIDA**: as functions `chat` e `learn-memory` usavam `SERVICE_ROLE_KEY` internamente (contas, cartões, orçamentos, transações, memórias — pipeline de RAG completo, e gravação de memórias) e **não tinham NENHUMA checagem de que o chamador era membro do `workspaceId`** enviado no corpo. Confirmado ao vivo antes do fix: usuário B, sem NENHUM vínculo com o workspace de A, mandava o UUID do workspace de A e o Cato respondia com o nome real de uma conta bancária daquele workspace.
  - **Fix aplicado** em `supabase/functions/chat/index.ts` e `supabase/functions/learn-memory/index.ts`: extrai o JWT do header `Authorization`, `auth.getUser(token)`, e checa membership via query direta em `workspace_members` (`.eq('workspace_id', workspaceId).eq('user_id', user.id)`) ANTES de tocar em qualquer dado — mesmo padrão já correto em `manage-members/index.ts`. **Importante**: a checagem usa query direta na tabela, não as RPCs `is_member_of`/`is_workspace_member` — essas dependem de `auth.uid()`, que fica `NULL` numa sessão autenticada com `service_role`, o que faria o check sempre falhar silenciosamente.
  - **Fix colateral necessário no cliente**: `src/views/Overview/Chat.vue` fazia `fetch()` cru nas 3 chamadas (mensagem, `get_history`, `learn-memory` em background) sem mandar `Authorization` nem `apikey` — nenhuma delas teria passado pela checagem nova (nem pelo Kong, que já exige JWT válido). Trocado pra `supabase.functions.invoke(...)`, que anexa os headers da sessão atual automaticamente.
  - `supabase/functions/embed-data/index.ts` tinha uma checagem mais fraca (só conferia que existia *algum* header `Authorization`, não validava o valor) — **corrigido em 04/09**: agora compara contra um segredo compartilhado (`EMBED_WEBHOOK_SECRET`, configurado no Database Webhook do Supabase Studio), fail-closed (rejeita se a env var não estiver configurada). Ameaça era diferente da de `chat`/`learn-memory` (é webhook de banco, não recebe `workspaceId` de cliente não confiável — não tem teste automatizado, sem trigger de webhook definido nas migrations deste projeto reconstruído, então nunca foi exercitado em runtime aqui).

#### 2.12 UserProfile (`/settings/user-profile`) — ✅ concluído
- Teste: `tests/ui/user_profile.robot` (3, estável).
- **Achado de classificação**: esta tela estava marcada errada como stub no levantamento inicial — a página (`Management/Settings/UserProfile.vue`) não chama Supabase diretamente, mas renderiza `ProfileCard.vue`, que tem lógica real (editar `profiles.full_name`, trocar senha via reautenticação + `auth.updateUser`). Lição: página que só importa componentes sem `.from()`/`.rpc()` óbvio merece checar os filhos antes de marcar N/A.
- Cobertura: editar nome completo reflete na tela, trocar senha com senha atual errada mostra erro e não muda nada, trocar senha com senha atual certa funciona ponta a ponta (senha antiga para de logar, nova funciona).
- **Achado cosmético menor, CORRIGIDO em 04/09**: `ProfileCard.vue` chamava `error(...)`/`success(...)` do `useNotification` com 1 argumento só em vários pontos, mas a função espera `(title, message)` — o toast sempre renderizava uma segunda linha vazia. Padronizado pra sempre passar título+mensagem.

---

## 3. Achados já feitos que viram ponto de atenção nos testes novos

Ao escrever os testes acima, ficar de olho nestes 3 padrões (já vimos acontecer 2x):

1. **RPCs `SECURITY DEFINER` sem checar membership** — antes de assumir que um RPC novo é seguro, checar se ele chama `is_workspace_member()`/`is_member_of()` internamente. Não confiar em "é RPC, deve ser seguro".
2. **Query com `.eq('workspace_id', ...)` que deveria incluir `workspace_id IS NULL`** — qualquer tela nova que leia `categories` (ou futuramente outra tabela com registro "global") repete o mesmo bug se copiar o padrão antigo.
3. **Triggers `handle_new_user`/afins com `coalesce()` que pode colapsar pra `NULL`** — já corrigido uma vez (nome do workspace), vale conferir se não tem padrão parecido em outro lugar antes de bater confiança total no RPC.

---

## 4. Ordem sugerida de execução

1. Accounts + CreditCards + Invoices (P0, dependem uns dos outros pra dado de teste)
2. Transactions + Statement + Subscriptions (P0)
3. Categories (regressão do bug) + Tags (P1)
4. MySpaces (P1)
5. Members — só depois de rodar `supabase functions serve` (P1)
6. ResetPassword/UpdatePassword/Invite (P2, fecha o auth)
7. Institutions (P2)

Cada item vira um `.robot` novo em `tests/ui/` e/ou `tests/api/`, seguindo o padrão já estabelecido (`resources/common.resource` + `resources/supabase_admin.py`).

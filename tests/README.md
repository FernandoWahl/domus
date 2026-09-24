# Testes automatizados — Domus

Robot Framework + Python. Cobre **UI** (`tests/ui/`, via `robotframework-browser`/Playwright) e **API/segurança** (`tests/api/`, via `RequestsLibrary` + uma lib Python própria em `resources/supabase_admin.py` pra criar/apagar usuários de teste e ler e-mails do Mailpit).

Pré-requisitos: Supabase local rodando (`supabase start`, na raiz do projeto) e o frontend rodando (`npm run dev`).

## Setup (uma vez)

```bash
cd tests
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
rfbrowser init          # baixa os browsers do Playwright (Chromium/Firefox/WebKit)
```

## Rodar

```bash
source .venv/bin/activate

# tudo
robot --outputdir results .

# só UI
robot --outputdir results ui/

# só API/segurança
robot --outputdir results api/

# um arquivo específico
robot --outputdir results ui/signin.robot

# um teste específico
robot --outputdir results -t "Login Com Credenciais Invalidas Mostra Erro" ui/signin.robot
```

Relatório em `results/report.html` (resumo) e `results/log.html` (passo a passo, com screenshots de falha automáticos da Browser library).

## Variáveis de ambiente (opcionais)

Por padrão os testes já apontam pro Supabase/frontend local padrão deste projeto. Pra sobrescrever:

```bash
export APP_BASE_URL=http://localhost:5174   # se a porta 5173 estava ocupada
export SUPABASE_URL=http://127.0.0.1:54321
export SUPABASE_SERVICE_ROLE_KEY=...         # se você mudou as chaves locais
export MAILPIT_URL=http://127.0.0.1:54324
```

`SUPABASE_SERVICE_ROLE_KEY` é necessário pra `supabase_admin.py` criar/apagar usuários de teste via Admin API — usa a chave local padrão do `supabase start` por default, só precisa exportar se você regenerou as chaves.

## O que tem aqui

| Arquivo | Cobre |
|---|---|
| `ui/signin.robot` | Formulário de login, credenciais inválidas, login válido |
| `ui/signup.robot` | Formulário de cadastro, bug de auto-login corrigido, fluxo completo de confirmação por e-mail (via Mailpit) |
| `api/auth_security.robot` | Acesso sem token, JWT adulterado, enumeração de e-mail no reset de senha, política de senha mínima, signup sem sessão automática |
| `api/rls_isolation.robot` | Isolamento multi-tenant: usuário não lê/escreve dado de workspace alheio — **inclui teste marcado `[VULNERABILIDADE CONHECIDA]`** documentando um vazamento real achado neste audit (ver abaixo) |
| `api/storage_security.robot` | Bucket privado `receipts`: upload anônimo bloqueado, isolamento por dono |
| `api/push_subscriptions_api.robot` | Web Push: `push_subscriptions` é user-scoped (não workspace) — B não lê/edita/apaga subscription de A, e A não cria subscription forjando `user_id` de B (bypass do WITH CHECK) |

### Vulnerabilidade conhecida (achada escrevendo estes testes)

`get_balance_before_date` é `SECURITY DEFINER` mas **não verifica** se quem chama é membro do `workspace_id` passado como parâmetro (diferente de `get_monthly_category_spending`, que chama `is_member_of()`). Qualquer usuário autenticado pode ler saldo de um workspace que não é seu, só sabendo o UUID. Herdado do schema original, não introduzido nesta reconstrução — só nunca tinha sido pego antes. Ainda não corrigido (decisão pendente — mesmo fix de `upsert_account`/`create_credit_card_complete`, ver `tests/PLANO_RLS_SEGURANCA.md`).

`get_balances_for_month` e `get_budget_status` tinham o mesmo problema — **corrigidas em 04/09** (migration `20260904150000_fix_get_balances_and_budget_status_membership.sql`), com regressão em `api/rls_isolation.robot`. `get_budget_status` também é chamada pela edge function `chat` via `service_role` (que já valida membership antes), então o fix deixa `service_role` passar e só bloqueia usuário comum acessando direto via REST.

Fix sugerido pras que restam: adicionar `if not is_workspace_member(p_workspace_id) then raise exception 'Access denied'; end if;` no início da função, igual já foi feito nas duas corrigidas.

Achado adicional (04/09, nunca documentado antes): a policy de SELECT em `profiles` é `using (true)` — qualquer usuário autenticado lê nome e e-mail de **qualquer outro usuário**, mesmo sem compartilhar workspace. Documentado e testado em `rls_isolation.robot`, fix pendente de decisão de produto (é intencional?). Matriz completa de RLS/isolamento por tabela e RPC em `tests/PLANO_RLS_SEGURANCA.md`.

## Simulação de saldo de contas (SQL)

`sql/account_balance_simulation.sql` cria contas `__SIM__`, lança ~20 transações em sequência (receita, despesa, taxa, pendente, cron de efetivação, transferência, edição/exclusão, reajuste, cartão, fatura, parcelado, fuso) e, após cada passo, compara o saldo esperado com todos os cálculos de saldo do sistema. Roda dentro de `BEGIN … ROLLBACK` — não grava nada.

```bash
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f tests/sql/account_balance_simulation.sql
```

Colunas: **A** = `get_balances_for_month` (Contas/Dashboard), **B** = `get_balance_before_date`, **C** = réplica do Extrato, **D** = réplica do Previsto do Dashboard, **venc** = pendentes já vencidas (deve ser 0). Regras do "esperado": saldo atual só com efetivadas, previsto = atual + pendentes do mês, taxas sempre descontadas. Sai com erro (código ≠ 0) se houver divergência. Não roda no último dia do mês (precisa de datas futuras dentro do mês).

## Extendendo

Cada `.robot` novo em `ui/` ou `api/` já herda `resources/common.resource` (variáveis de URL/keys + keywords de browser/sessão) só importando com `Resource   ../resources/common.resource`. Pra novas ações de setup/cleanup de dado de teste, adicione uma função em `resources/supabase_admin.py` — vira keyword automaticamente.

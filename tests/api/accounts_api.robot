*** Settings ***
Documentation    Testes de API/segurança das contas (accounts): RPC upsert_account,
...              trigger enforce_single_default_account, RPC get_balances_for_month,
...              e checagem de multi-tenancy na própria RPC (SECURITY DEFINER).
Resource         ../resources/common.resource
Library          DateTime
Suite Setup       Setup Accounts Test Users
Suite Teardown    Teardown Two Isolated Users


*** Variables ***
${USER_A_ID}         ${NONE}
${USER_B_ID}          ${NONE}
${USER_A_TOKEN}       ${NONE}
${USER_B_TOKEN}       ${NONE}
${WORKSPACE_A_ID}     ${NONE}
${WORKSPACE_B_ID}     ${NONE}


*** Test Cases ***
Upsert Account Cria E Reutiliza Transacao De Saldo Inicial
    [Documentation]    upsert_account deve criar 1 transação 'Saldo Inicial'
    ...                vinculada via initial_balance_transaction_id na criação,
    ...                e REUTILIZAR (não duplicar) essa transação numa edição
    ...                posterior de saldo.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}

    # Cria com saldo inicial positivo (deve virar transação type=income)
    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta API QA    p_type=checking
    ...    p_initial_balance=500    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    ${account_id}=    Set Variable    ${resp.json()}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}&select=initial_balance_transaction_id
    ...    headers=${headers}
    ${tx_id}=    Set Variable    ${resp.json()[0]}[initial_balance_transaction_id]
    Should Not Be Equal    ${tx_id}    ${NONE}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transactions?id=eq.${tx_id}&select=amount,type,merchant_name
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    500
    Should Be Equal As Strings    ${resp.json()[0]}[type]    income
    Should Be Equal As Strings    ${resp.json()[0]}[merchant_name]    Saldo Inicial

    # Edita pra saldo negativo — deve REUTILIZAR a mesma transação (não criar outra)
    ${body}=    Create Dictionary
    ...    p_id=${account_id}    p_name=Conta API QA    p_type=checking
    ...    p_initial_balance=-200    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}&select=initial_balance_transaction_id
    ...    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[initial_balance_transaction_id]    ${tx_id}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transactions?id=eq.${tx_id}&select=amount,type
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    200
    Should Be Equal As Strings    ${resp.json()[0]}[type]    expense

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transactions?workspace_id=eq.${WORKSPACE_A_ID}&merchant_name=eq.Saldo Inicial&select=id
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    1

Trigger Enforce Single Default Account So Deixa Uma Conta Padrao
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}

    ${body_1}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Padrao 1    p_type=cash
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${True}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp_1}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body_1}
    Status Should Be    200    ${resp_1}
    ${account_1_id}=    Set Variable    ${resp_1.json()}

    ${body_2}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Padrao 2    p_type=cash
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${True}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp_2}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body_2}
    Status Should Be    200    ${resp_2}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_1_id}&select=is_default    headers=${headers}
    Should Be Equal    ${resp.json()[0]}[is_default]    ${False}

Get Balances For Month Calcula Saldo Mensal Corretamente
    [Documentation]    Cria conta com saldo inicial 1000 + 1 receita de 300 e
    ...                1 despesa de 100 no mês corrente, e confirma que a RPC
    ...                soma tudo certo (income inclui a transação de saldo inicial).
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}

    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Saldos QA    p_type=checking
    ...    p_initial_balance=1000    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body}
    ${account_id}=    Set Variable    ${resp.json()}

    ${income_tx}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    account_id=${account_id}
    ...    amount=300    type=income    merchant_name=Receita QA
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${income_tx}

    ${expense_tx}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    account_id=${account_id}
    ...    amount=100    type=expense    merchant_name=Despesa QA
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${expense_tx}

    ${now}=    Get Current Date    result_format=%Y-%m-%dT00:00:00Z
    ${body}=    Create Dictionary    p_month=${now}    p_workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_balances_for_month    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}

    ${row}=    Set Variable    ${NONE}
    FOR    ${r}    IN    @{resp.json()}
        IF    "${r}[account_id]" == "${account_id}"
            ${row}=    Set Variable    ${r}
        END
    END
    Should Not Be Equal    ${row}    ${NONE}
    Should Be Equal As Numbers    ${row}[income]    1300
    Should Be Equal As Numbers    ${row}[expenses]    100
    Should Be Equal As Numbers    ${row}[initial_balance]    1000
    Should Be Equal As Numbers    ${row}[saldo_atual]    1200

Usuario B Nao Le Edita Ou Apaga Conta De A Via REST Direto
    [Documentation]    RLS de "accounts" nunca tinha sido exercitada com REST
    ...                direto (só via RPC upsert_account, que é o já testado
    ...                acima). Cria uma conta com A e confirma que B (workspace
    ...                totalmente separado) não SELECT/UPDATE/DELETE ela.
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Isolamento QA    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers_a}    json=${body}
    ${account_id}=    Set Variable    ${resp.json()}

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${patch}=    Create Dictionary    name=Hackeada Pela B
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}&select=name    headers=${headers_a}
    Should Be Equal As Strings    ${resp.json()[0]}[name]    Conta Isolamento QA

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}&select=id    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

Excluir Conta Com Assinatura Vinculada Nao Quebra Check Constraint (Regressao Do Fix)
    [Documentation]    subscriptions_account_id_fkey usava ON DELETE SET NULL —
    ...                parecia razoável, mas numa assinatura vinculada a conta
    ...                (credit_card_id já é null) isso deixava os dois campos
    ...                nulos e violava sub_source_check (erro 23514) na hora de
    ...                excluir a conta. CORRIGIDO na migration 20260905010000:
    ...                trocado pra CASCADE, mesma decisão já tomada pro cartão
    ...                (migration 20260905000000).
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Com Assinatura QA    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body}
    ${account_id}=    Set Variable    ${resp.json()}

    ${sub}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    name=Assinatura Vinculada A Conta QA    amount=19.90
    ...    account_id=${account_id}    frequency=monthly    next_due_date=2026-01-10
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/subscriptions    headers=${headers}    json=${sub}
    ...    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/subscriptions?account_id=eq.${account_id}&select=id
    ...    headers=${headers}
    ${sub_id}=    Set Variable    ${resp.json()[0]}[id]

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}    headers=${headers}
    ...    expected_status=any
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/subscriptions?id=eq.${sub_id}&select=id    headers=${headers}
    Length Should Be    ${resp.json()}    0

Upsert Account Rejeita Workspace Alheio (Regressao Do Fix)
    [Documentation]    ACHADO NESTE AUDIT, CORRIGIDO (migration 20260904160000):
    ...                upsert_account é SECURITY DEFINER e não checava
    ...                is_workspace_member internamente antes de gravar. Usuário
    ...                A conseguia criar uma conta DENTRO do workspace do
    ...                usuário B só passando o p_workspace_id dele. Fix:
    ...                is_workspace_member(p_workspace_id) no início da função.
    ...                Também corrigido: o branch de UPDATE (p_id) agora exige
    ...                `workspace_id = p_workspace_id`, impedindo editar um p_id
    ...                de outro workspace mesmo passando o próprio workspace_id
    ...                válido no parâmetro.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Invasora    p_type=cash
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_B_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body}
    ...    expected_status=any
    Status Should Not Be    200    ${resp}


*** Keywords ***
Setup Accounts Test Users
    Setup Two Isolated Users
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    Set Suite Variable    ${WORKSPACE_A_ID}    ${resp.json()[0]}[id]

*** Settings ***
Documentation    Testes de UI do Extrato (/transactions/statement e
...              /accounts/:id/transactions/statement): saldo de meses
...              anteriores (RPC get_balance_before_date) e saldo total
...              acumulado do período, com dado semeado via API pra evitar
...              depender do modal de transação (ver nota de instabilidade em
...              tests/ui/transactions.robot). Cada teste cria sua própria
...              conta dentro do workspace da suíte e navega pela rota
...              por-conta (/accounts/:id/...) pra não misturar transações
...              de um teste com o saldo agregado de outro.
Resource         ../resources/common.resource
Library          DateTime
Suite Setup       Setup Logged In User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}
${WORKSPACE_ID}    ${NONE}
${AUTH_HEADERS}     ${NONE}


*** Test Cases ***
Extrato Mostra Saldo De Meses Anteriores Zero E Saldo Total Correto
    [Documentation]    Conta criada com saldo inicial 1000 (vira transação
    ...                income "Saldo Inicial" hoje) + receita 300 + despesa 100,
    ...                todas no mês corrente — saldo de meses anteriores deve
    ...                ser zero (nada antes do dia 1) e saldo total 1.200,00.
    ${account_id}=    Create Test Account    Conta Extrato QA    ${1000}
    Create Test Transaction    ${account_id}    300    income    Receita Extrato QA
    Create Test Transaction    ${account_id}    100    expense    Despesa Extrato QA

    Go To    ${BASE_URL}/accounts/${account_id}/transactions/statement
    Statement Should Show Balances    0,00    1.200,00

Extrato Acumula Saldo De Meses Anteriores Corretamente
    [Documentation]    Conta criada sem saldo inicial. Transações de ~32 dias
    ...                atrás (fora do mês corrente, garantidamente antes do
    ...                dia 1) somam 300 (receita 500 - despesa 200) — isso é
    ...                o "saldo de meses anteriores". Transações do mês
    ...                corrente somam 200 (receita 300 - despesa 100). Saldo
    ...                total esperado: 500,00. Confirma também que a RPC
    ...                get_balances_for_month (usada pela tela Contas) chega
    ...                no mesmo saldo, pra garantir que Extrato e Contas nunca
    ...                divergem pro mesmo conjunto de transações.
    ${account_id}=    Create Test Account    Conta Extrato Historico QA    ${0}
    ${past_date}=    Get Current Date    increment=-32 days    result_format=%Y-%m-%dT12:00:00Z

    Create Test Transaction    ${account_id}    500    income    Receita Mes Anterior QA    date=${past_date}
    Create Test Transaction    ${account_id}    200    expense    Despesa Mes Anterior QA    date=${past_date}
    Create Test Transaction    ${account_id}    300    income    Receita Mes Atual QA
    Create Test Transaction    ${account_id}    100    expense    Despesa Mes Atual QA

    Go To    ${BASE_URL}/accounts/${account_id}/transactions/statement
    Statement Should Show Balances    300,00    500,00

    ${now}=    Get Current Date    result_format=%Y-%m-%dT00:00:00Z
    ${body}=    Create Dictionary    p_month=${now}    p_workspace_id=${WORKSPACE_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_balances_for_month    headers=${AUTH_HEADERS}    json=${body}
    Status Should Be    200    ${resp}
    ${row}=    Set Variable    ${NONE}
    FOR    ${r}    IN    @{resp.json()}
        IF    "${r}[account_id]" == "${account_id}"
            ${row}=    Set Variable    ${r}
        END
    END
    Should Not Be Equal    ${row}    ${NONE}
    Should Be Equal As Numbers    ${row}[saldo_atual]    500


*** Keywords ***
Setup Logged In User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Extrato QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    ${token}=    Set Variable    ${session}[access_token]

    ${headers}=    Create Supabase Session    ${token}
    Set Suite Variable    ${AUTH_HEADERS}    ${headers}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers}
    Set Suite Variable    ${WORKSPACE_ID}    ${resp.json()[0]}[id]

    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

Create Test Account
    [Documentation]    Cria uma conta checking isolada no workspace da suíte
    ...                via RPC upsert_account (mesmo fluxo real do app).
    [Arguments]    ${name}    ${initial_balance}
    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=${name}    p_type=checking
    ...    p_initial_balance=${initial_balance}    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${AUTH_HEADERS}    json=${body}
    Status Should Be    200    ${resp}
    RETURN    ${resp.json()}

Create Test Transaction
    [Documentation]    Insere uma transação direto via REST (sem passar pelo
    ...                modal). Data opcional — sem ela, PostgREST usa o
    ...                default da coluna (hoje).
    [Arguments]    ${account_id}    ${amount}    ${type}    ${merchant_name}    ${date}=${NONE}
    ${tx}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    account_id=${account_id}
    ...    amount=${amount}    type=${type}    merchant_name=${merchant_name}
    IF    $date is not None
        Set To Dictionary    ${tx}    date=${date}
    END
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${AUTH_HEADERS}    json=${tx}
    Status Should Be    201    ${resp}

Statement Should Show Balances
    [Documentation]    Confirma os valores de "Saldo de meses anteriores" e
    ...                "Saldo Total" exibidos na tela de Extrato.
    [Arguments]    ${previous_balance}    ${total_balance}
    Wait For Elements State    text=Saldo de meses anteriores    visible
    Get Text
    ...    xpath=//span[text()="Saldo de meses anteriores"]/ancestor::div[contains(@class,"justify-between")][1]//span[contains(@class,"font-bold")]
    ...    contains    ${previous_balance}
    Get Text
    ...    xpath=//span[text()="Saldo Total"]/ancestor::div[contains(@class,"justify-between")][1]//span[contains(@class,"font-bold")]
    ...    contains    ${total_balance}

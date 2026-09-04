*** Settings ***
Documentation    Testes de UI do Extrato (/transactions/statement): saldo de
...              meses anteriores (RPC get_balance_before_date) e saldo total
...              acumulado do período, com dado semeado via API pra evitar
...              depender do modal de transação (ver nota de instabilidade em
...              tests/ui/transactions.robot).
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User With Statement Data
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}


*** Test Cases ***
Extrato Mostra Saldo De Meses Anteriores Zero E Saldo Total Correto
    [Documentation]    Conta criada com saldo inicial 1000 (vira transação
    ...                income "Saldo Inicial" hoje) + receita 300 + despesa 100,
    ...                todas no mês corrente — saldo de meses anteriores deve
    ...                ser zero (nada antes do dia 1) e saldo total 1.200,00.
    Go To    ${BASE_URL}/transactions/statement
    Wait For Elements State    text=Saldo de meses anteriores    visible
    Get Text
    ...    xpath=//span[text()="Saldo de meses anteriores"]/ancestor::div[contains(@class,"justify-between")][1]//span[contains(@class,"font-bold")]
    ...    contains    0,00
    Get Text
    ...    xpath=//span[text()="Saldo Total"]/ancestor::div[contains(@class,"justify-between")][1]//span[contains(@class,"font-bold")]
    ...    contains    1.200,00


*** Keywords ***
Setup Logged In User With Statement Data
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Extrato QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    ${token}=    Set Variable    ${session}[access_token]

    ${headers}=    Create Supabase Session    ${token}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers}
    ${ws}=    Set Variable    ${resp.json()[0]}[id]

    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Extrato QA    p_type=checking
    ...    p_initial_balance=1000    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${ws}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body}
    ${account_id}=    Set Variable    ${resp.json()}

    ${income}=    Create Dictionary
    ...    workspace_id=${ws}    account_id=${account_id}
    ...    amount=300    type=income    merchant_name=Receita Extrato QA
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${income}

    ${expense}=    Create Dictionary
    ...    workspace_id=${ws}    account_id=${account_id}
    ...    amount=100    type=expense    merchant_name=Despesa Extrato QA
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${expense}

    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

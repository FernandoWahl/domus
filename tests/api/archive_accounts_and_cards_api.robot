*** Settings ***
Documentation    Testes de API da feature de arquivar contas e cartões
...              (colunas accounts.archived/archived_at e
...              credit_cards.archived/archived_at, migration
...              20260905050000_add_archived_to_accounts_and_credit_cards.sql).
...              Arquivar NÃO é delete: transações vinculadas continuam
...              acessíveis normalmente depois.
Resource         ../resources/common.resource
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
Accounts E Credit Cards Nascem Nao Arquivados
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${account_id}=    Create Test Account    ${headers}    Conta Arquivar QA
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}&select=archived,archived_at
    ...    headers=${headers}
    Should Be Equal    ${resp.json()[0]}[archived]    ${False}
    Should Be Equal    ${resp.json()[0]}[archived_at]    ${NONE}

    ${card_id}=    Create Test Credit Card    ${headers}    Cartao Arquivar QA
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_id}&select=archived,archived_at
    ...    headers=${headers}
    Should Be Equal    ${resp.json()[0]}[archived]    ${False}
    Should Be Equal    ${resp.json()[0]}[archived_at]    ${NONE}

Arquivar Conta Mantem Transacoes Intactas E Permite Desarquivar
    [Documentation]    Arquivar é update, não delete — a transação vinculada
    ...                continua existindo e acessível via REST antes, durante
    ...                e depois do arquivamento/desarquivamento.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${account_id}=    Create Test Account    ${headers}    Conta Com Transacao QA

    ${tx}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    account_id=${account_id}
    ...    amount=150    type=expense    merchant_name=Despesa Antes De Arquivar QA
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${tx}
    Status Should Be    201    ${resp}

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transactions?account_id=eq.${account_id}&merchant_name=eq.Despesa Antes De Arquivar QA&select=id
    ...    headers=${headers}
    ${tx_id}=    Set Variable    ${resp.json()[0]}[id]

    # Arquiva
    ${patch}=    Create Dictionary    archived=${True}    archived_at=2026-09-05T12:00:00Z
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}
    ...    headers=${headers}    json=${patch}
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}&select=archived
    ...    headers=${headers}
    Should Be Equal    ${resp.json()[0]}[archived]    ${True}

    # Transação continua acessível e com os mesmos dados
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transactions?id=eq.${tx_id}&select=amount,account_id
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    150
    Should Be Equal As Strings    ${resp.json()[0]}[account_id]    ${account_id}

    # Desarquiva
    ${patch}=    Create Dictionary    archived=${False}    archived_at=${NONE}
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}
    ...    headers=${headers}    json=${patch}
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}&select=archived,archived_at
    ...    headers=${headers}
    Should Be Equal    ${resp.json()[0]}[archived]    ${False}
    Should Be Equal    ${resp.json()[0]}[archived_at]    ${NONE}

Arquivar Cartao Mantem Fatura E Transacoes Intactas
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${card_id}=    Create Test Credit Card    ${headers}    Cartao Com Fatura QA

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?credit_card_id=eq.${card_id}&select=id
    ...    headers=${headers}
    ${invoice_id}=    Set Variable    ${resp.json()[0]}[id]

    ${patch}=    Create Dictionary    archived=${True}    archived_at=2026-09-05T12:00:00Z
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_id}
    ...    headers=${headers}    json=${patch}
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}&select=id,credit_card_id
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    1
    Should Be Equal As Strings    ${resp.json()[0]}[credit_card_id]    ${card_id}

Usuario B Nao Consegue Arquivar Conta Ou Cartao Do Usuario A
    [Documentation]    RLS de update em accounts/credit_cards é restrita a
    ...                membros do workspace — B (workspace totalmente
    ...                separado) tentando arquivar algo de A deve afetar 0
    ...                linhas.
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}

    ${account_id}=    Create Test Account    ${headers_a}    Conta Isolamento Arquivar QA
    ${card_id}=    Create Test Credit Card    ${headers_a}    Cartao Isolamento Arquivar QA

    ${patch}=    Create Dictionary    archived=${True}
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}
    ...    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_id}
    ...    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?id=eq.${account_id}&select=archived
    ...    headers=${headers_a}
    Should Be Equal    ${resp.json()[0]}[archived]    ${False}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_id}&select=archived
    ...    headers=${headers_a}
    Should Be Equal    ${resp.json()[0]}[archived]    ${False}


*** Keywords ***
Create Test Account
    [Arguments]    ${headers}    ${name}
    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=${name}    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    RETURN    ${resp.json()}

Create Test Credit Card
    [Arguments]    ${headers}    ${name}
    ${body}=    Create Dictionary
    ...    p_name=${name}    p_workspace_id=${WORKSPACE_A_ID}
    ...    p_institution_id=${NONE}    p_limit_amount=1000    p_closing_day=5    p_due_day=10
    ...    p_default_payment_account_id=${NONE}    p_color=#000000    p_brand=${NONE}
    ...    p_initial_balance=0    p_adjust_due_date_to_business_day=${True}
    ...    p_is_closing_date_dynamic=${False}    p_closing_days_buffer=${NONE}
    ...    p_is_main=${False}    p_last_4_digits=${NONE}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_credit_card_complete    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    RETURN    ${resp.json()}[id]

Setup Accounts Test Users
    Setup Two Isolated Users
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    Set Suite Variable    ${WORKSPACE_A_ID}    ${resp.json()[0]}[id]

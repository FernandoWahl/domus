*** Settings ***
Documentation    Testes de UI da tela de Faturas de um cartão
...              (/credit-cards/:id/invoices). Usa a API diretamente pra
...              criar o cartão (mais rápido/estável que passar pelo form),
...              e testa a listagem/filtro pela tela.
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User With Card
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}
${TOKEN}            ${NONE}
${WORKSPACE_ID}     ${NONE}
${CARD_ID}          ${NONE}


*** Test Cases ***
Tela De Faturas Carrega Direto Por Link Profundo E Lista Fatura Criada
    [Documentation]    Regressão: acessar /credit-cards/:id/invoices via hard
    ...                reload (link direto/bookmark) precisa funcionar — mesma
    ...                classe de bug de TDZ/race encontrada e corrigida em Accounts.
    Go To    ${BASE_URL}/credit-cards/${CARD_ID}/invoices
    Wait For Elements State    text=Cartao Faturas QA    visible
    Wait For Elements State    span:text("Aberta")    visible
    Get Text    text=R$ 400,00    contains    400,00

Filtro De Status Fechadas Nao Mostra Fatura Aberta
    Go To    ${BASE_URL}/credit-cards/${CARD_ID}/invoices
    Select Options By    select >> nth=0    value    closed
    Wait For Elements State    text=Nenhuma fatura encontrada    visible

Botao Ver Transacoes Abre Modal Com Transacao Da Fatura
    [Documentation]    Regressão: viewTransactions() era um stub morto (só
    ...                console.log, não navegava/abria nada). Corrigido pra
    ...                abrir um modal com as transações da fatura.
    Go To    ${BASE_URL}/credit-cards/${CARD_ID}/invoices
    Wait For Elements State    text=Cartao Faturas QA    visible
    Click    text=Ver Transações
    Wait For Elements State    text=Saldo Inicial da Fatura    visible
    Get Text    text=R$ 400,00 >> nth=1    contains    400,00


*** Keywords ***
Setup Logged In User With Card
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Faturas QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    Set Suite Variable    ${TOKEN}    ${session}[access_token]

    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers}
    Set Suite Variable    ${WORKSPACE_ID}    ${resp.json()[0]}[id]

    ${body}=    Create Dictionary
    ...    p_name=Cartao Faturas QA    p_workspace_id=${WORKSPACE_ID}
    ...    p_institution_id=${NONE}    p_limit_amount=2000    p_closing_day=5    p_due_day=15
    ...    p_default_payment_account_id=${NONE}    p_color=#000000    p_brand=${NONE}
    ...    p_initial_balance=400    p_adjust_due_date_to_business_day=${True}
    ...    p_is_closing_date_dynamic=${False}    p_closing_days_buffer=${NONE}
    ...    p_is_main=${False}    p_last_4_digits=${NONE}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_credit_card_complete    headers=${headers}    json=${body}
    Set Suite Variable    ${CARD_ID}    ${resp.json()}[id]

    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

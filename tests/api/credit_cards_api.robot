*** Settings ***
Documentation    Testes de API/segurança de cartões: RPC create_credit_card_complete,
...              trigger enforce_single_main_card, idempotência de
...              get_or_create_invoice_for_card, e checagem de multi-tenancy
...              na própria RPC (SECURITY DEFINER).
Resource         ../resources/common.resource
Library          DateTime
Suite Setup       Setup Credit Cards Test Users
Suite Teardown    Teardown Two Isolated Users


*** Variables ***
${USER_A_ID}         ${NONE}
${USER_B_ID}          ${NONE}
${USER_A_TOKEN}       ${NONE}
${USER_B_TOKEN}       ${NONE}
${WORKSPACE_A_ID}     ${NONE}
${WORKSPACE_B_ID}     ${NONE}


*** Test Cases ***
Create Credit Card Complete Cria Cartao E Fatura Com Saldo Inicial
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_name=Cartao API QA    p_workspace_id=${WORKSPACE_A_ID}
    ...    p_institution_id=${NONE}    p_limit_amount=3000    p_closing_day=5    p_due_day=10
    ...    p_default_payment_account_id=${NONE}    p_color=#000000    p_brand=${NONE}
    ...    p_initial_balance=250    p_adjust_due_date_to_business_day=${True}
    ...    p_is_closing_date_dynamic=${False}    p_closing_days_buffer=${NONE}
    ...    p_is_main=${False}    p_last_4_digits=${NONE}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_credit_card_complete    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    ${card_id}=    Set Variable    ${resp.json()}[id]
    ${invoice_id}=    Set Variable    ${resp.json()}[invoice_id]
    Should Not Be Equal    ${card_id}    ${NONE}
    Should Not Be Equal    ${invoice_id}    ${NONE}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}&select=total_amount,status,credit_card_id
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[total_amount]    250
    Should Be Equal As Strings    ${resp.json()[0]}[status]    open
    Should Be Equal As Strings    ${resp.json()[0]}[credit_card_id]    ${card_id}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transactions?invoice_id=eq.${invoice_id}&select=amount,type,merchant_name
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    250
    Should Be Equal As Strings    ${resp.json()[0]}[type]    expense
    Should Be Equal As Strings    ${resp.json()[0]}[merchant_name]    Saldo Inicial da Fatura

Get Or Create Invoice For Card E Idempotente No Mesmo Periodo
    [Documentation]    Chamar a RPC auxiliar 2x para o mesmo cartão/data não
    ...                deve duplicar fatura — deve devolver o mesmo invoice_id.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_name=Cartao Idempotencia QA    p_workspace_id=${WORKSPACE_A_ID}
    ...    p_institution_id=${NONE}    p_limit_amount=1000    p_closing_day=15    p_due_day=20
    ...    p_default_payment_account_id=${NONE}    p_color=#000000    p_brand=${NONE}
    ...    p_initial_balance=0    p_adjust_due_date_to_business_day=${True}
    ...    p_is_closing_date_dynamic=${False}    p_closing_days_buffer=${NONE}
    ...    p_is_main=${False}    p_last_4_digits=${NONE}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_credit_card_complete    headers=${headers}    json=${body}
    ${card_id}=    Set Variable    ${resp.json()}[id]
    ${invoice_id_1}=    Set Variable    ${resp.json()}[invoice_id]

    ${today}=    Get Current Date    result_format=%Y-%m-%d
    ${body2}=    Create Dictionary    p_card_id=${card_id}    p_date=${today}
    ${resp2}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card    headers=${headers}    json=${body2}
    Status Should Be    200    ${resp2}
    Should Be Equal As Strings    ${resp2.json()}    ${invoice_id_1}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?credit_card_id=eq.${card_id}&select=id    headers=${headers}
    Length Should Be    ${resp.json()}    1

Trigger Enforce Single Main Card So Deixa Um Cartao Principal
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body_1}=    Create Dictionary
    ...    p_name=Cartao Principal 1    p_workspace_id=${WORKSPACE_A_ID}
    ...    p_institution_id=${NONE}    p_limit_amount=500    p_closing_day=1    p_due_day=10
    ...    p_default_payment_account_id=${NONE}    p_color=#000000    p_brand=${NONE}
    ...    p_initial_balance=0    p_adjust_due_date_to_business_day=${False}
    ...    p_is_closing_date_dynamic=${False}    p_closing_days_buffer=${NONE}
    ...    p_is_main=${True}    p_last_4_digits=${NONE}
    ${resp_1}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_credit_card_complete    headers=${headers}    json=${body_1}
    ${card_1_id}=    Set Variable    ${resp_1.json()}[id]

    ${body_2}=    Create Dictionary
    ...    p_name=Cartao Principal 2    p_workspace_id=${WORKSPACE_A_ID}
    ...    p_institution_id=${NONE}    p_limit_amount=500    p_closing_day=1    p_due_day=10
    ...    p_default_payment_account_id=${NONE}    p_color=#000000    p_brand=${NONE}
    ...    p_initial_balance=0    p_adjust_due_date_to_business_day=${False}
    ...    p_is_closing_date_dynamic=${False}    p_closing_days_buffer=${NONE}
    ...    p_is_main=${True}    p_last_4_digits=${NONE}
    POST    ${SUPABASE_URL}/rest/v1/rpc/create_credit_card_complete    headers=${headers}    json=${body_2}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_1_id}&select=is_main    headers=${headers}
    Should Be Equal    ${resp.json()[0]}[is_main]    ${False}

Usuario B Nao Le Edita Ou Apaga Cartao De A Via REST Direto
    [Documentation]    RLS de "credit_cards" nunca tinha sido exercitada com
    ...                REST direto (só a RPC de criação é testada cross-tenant).
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_name=Cartao Isolamento QA    p_workspace_id=${WORKSPACE_A_ID}
    ...    p_institution_id=${NONE}    p_limit_amount=500    p_closing_day=1    p_due_day=10
    ...    p_default_payment_account_id=${NONE}    p_color=#000000    p_brand=${NONE}
    ...    p_initial_balance=0    p_adjust_due_date_to_business_day=${False}
    ...    p_is_closing_date_dynamic=${False}    p_closing_days_buffer=${NONE}
    ...    p_is_main=${False}    p_last_4_digits=${NONE}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_credit_card_complete    headers=${headers_a}    json=${body}
    ${card_id}=    Set Variable    ${resp.json()}[id]

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${patch}=    Create Dictionary    name=Hackeado Pela B
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_id}    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_id}&select=name    headers=${headers_a}
    Should Be Equal As Strings    ${resp.json()[0]}[name]    Cartao Isolamento QA

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_id}    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_id}&select=id    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

Excluir Cartao Com Assinatura Vinculada Nao Quebra Com Erro De FK (Regressao Do Fix)
    [Documentation]    subscriptions_credit_card_id_fkey não tinha ON DELETE
    ...                CASCADE (só account_id tinha) — excluir um cartão com
    ...                assinatura vinculada quebrava com erro de FK cru pro
    ...                usuário em vez de ser tratado. CORRIGIDO na migration
    ...                20260905000000: agora a assinatura é removida junto
    ...                (cascade), igual já acontecia com fatura/transações.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_name=Cartao Com Assinatura QA    p_workspace_id=${WORKSPACE_A_ID}
    ...    p_institution_id=${NONE}    p_limit_amount=500    p_closing_day=1    p_due_day=10
    ...    p_default_payment_account_id=${NONE}    p_color=#000000    p_brand=${NONE}
    ...    p_initial_balance=0    p_adjust_due_date_to_business_day=${False}
    ...    p_is_closing_date_dynamic=${False}    p_closing_days_buffer=${NONE}
    ...    p_is_main=${False}    p_last_4_digits=${NONE}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_credit_card_complete    headers=${headers}    json=${body}
    ${card_id}=    Set Variable    ${resp.json()}[id]

    ${sub}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    name=Assinatura Vinculada Ao Cartao QA    amount=29.90
    ...    credit_card_id=${card_id}    frequency=monthly    next_due_date=2026-01-10
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/subscriptions    headers=${headers}    json=${sub}
    ...    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/subscriptions?credit_card_id=eq.${card_id}&select=id
    ...    headers=${headers}
    ${sub_id}=    Set Variable    ${resp.json()[0]}[id]

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/credit_cards?id=eq.${card_id}    headers=${headers}
    ...    expected_status=any
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/subscriptions?id=eq.${sub_id}&select=id    headers=${headers}
    Length Should Be    ${resp.json()}    0

Create Credit Card Complete Rejeita Workspace Alheio (Regressao Do Fix)
    [Documentation]    Mesma classe de falha do upsert_account, CORRIGIDA
    ...                (migration 20260904160000): create_credit_card_complete
    ...                agora checa is_workspace_member(p_workspace_id) antes de
    ...                criar cartão+fatura.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_name=Cartao Invasor    p_workspace_id=${WORKSPACE_B_ID}
    ...    p_institution_id=${NONE}    p_limit_amount=100    p_closing_day=1    p_due_day=10
    ...    p_default_payment_account_id=${NONE}    p_color=#000000    p_brand=${NONE}
    ...    p_initial_balance=0    p_adjust_due_date_to_business_day=${False}
    ...    p_is_closing_date_dynamic=${False}    p_closing_days_buffer=${NONE}
    ...    p_is_main=${False}    p_last_4_digits=${NONE}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_credit_card_complete    headers=${headers}    json=${body}
    ...    expected_status=any
    Status Should Not Be    200    ${resp}


*** Keywords ***
Setup Credit Cards Test Users
    Setup Two Isolated Users
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    Set Suite Variable    ${WORKSPACE_A_ID}    ${resp.json()[0]}[id]

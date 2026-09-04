*** Settings ***
Documentation    Testes de API de categorias: RPC get_monthly_category_spending
...              (já checa membership internamente — diferente de upsert_account/
...              create_credit_card_complete) e RLS de categorias globais
...              (workspace_id IS NULL não pode ser editada/apagada por usuário comum).
Resource         ../resources/common.resource
Suite Setup       Setup Categories Test User
Suite Teardown    Teardown Test User


*** Variables ***
${TEST_USER_ID}      ${NONE}
${TOKEN}              ${NONE}
${WORKSPACE_ID}       ${NONE}
${ACCOUNT_ID}         ${NONE}
${USER_B_ID}          ${NONE}
${USER_B_TOKEN}       ${NONE}


*** Test Cases ***
Get Monthly Category Spending Reflete Transacao Nova (Regressao Do Fix)
    [Documentation]    ACHADO NESTE AUDIT, CORRIGIDO (migration 20260904170000):
    ...                monthly_category_spending é uma MATERIALIZED VIEW criada
    ...                com `WITH DATA` — populada uma única vez, no momento em
    ...                que a migration rodou (banco vazio), e nunca mais
    ...                atualizada. "Gasto por categoria" em Categories.vue
    ...                ficava R$ 0,00 pra SEMPRE. Fix: trigger
    ...                (AFTER INSERT/UPDATE/DELETE em transactions, statement-
    ...                level) chamando REFRESH MATERIALIZED VIEW CONCURRENTLY.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/categories?name=eq.Alimentação&select=id    headers=${headers}
    ${category_id}=    Set Variable    ${resp.json()[0]}[id]

    ${tx1}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    account_id=${ACCOUNT_ID}    category_id=${category_id}
    ...    amount=50    type=expense    merchant_name=Mercado 1    date=2026-05-10T00:00:00Z
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${tx1}

    ${tx2}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    account_id=${ACCOUNT_ID}    category_id=${category_id}
    ...    amount=30    type=expense    merchant_name=Mercado 2    date=2026-05-20T00:00:00Z
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${tx2}

    ${body}=    Create Dictionary    p_workspace_id=${WORKSPACE_ID}    p_month=2026-05-01
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_monthly_category_spending    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}

    ${row}=    Set Variable    ${NONE}
    FOR    ${r}    IN    @{resp.json()}
        IF    "${r}[category_id]" == "${category_id}"
            ${row}=    Set Variable    ${r}
        END
    END
    Should Not Be Equal    ${row}    ${NONE}
    Should Be Equal As Numbers    ${row}[total_amount]    80

Get Monthly Category Spending Recusa Workspace Alheio
    [Documentation]    Diferente de upsert_account/create_credit_card_complete,
    ...                esta função checa is_member_of() antes de retornar — deve
    ...                dar erro (não vazar dado) pra workspace de que o usuário
    ...                não é membro.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${body}=    Create Dictionary    p_workspace_id=00000000-0000-0000-0000-000000000000    p_month=2026-05-01
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_monthly_category_spending    headers=${headers}    json=${body}
    ...    expected_status=any
    Status Should Not Be    200    ${resp}

Usuario B Nao Le Edita Ou Apaga Categoria Nao-Global De A
    [Documentation]    Os testes de RLS de categories só cobriam proteção da
    ...                categoria GLOBAL (workspace_id IS NULL) — nunca "user A
    ...                cria categoria própria (workspace_id = A) e B tenta
    ...                acessar". Diferente do global, aqui workspace_id não é
    ...                NULL — é o cenário comum do dia a dia.
    ${headers_a}=    Create Supabase Session    ${TOKEN}
    ${cat}=    Create Dictionary    name=Categoria Isolamento QA    workspace_id=${WORKSPACE_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/categories    headers=${headers_a}    json=${cat}    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/categories?name=eq.Categoria Isolamento QA&select=id    headers=${headers_a}
    ${category_id}=    Set Variable    ${resp.json()[0]}[id]

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/categories?id=eq.${category_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${patch}=    Create Dictionary    name=Hackeada Pela B
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/categories?id=eq.${category_id}    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/categories?id=eq.${category_id}&select=name    headers=${headers_a}
    Should Be Equal As Strings    ${resp.json()[0]}[name]    Categoria Isolamento QA

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/categories?id=eq.${category_id}    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/categories?id=eq.${category_id}&select=id    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

Usuario Comum Nao Consegue Editar Categoria Global
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/categories?name=eq.Alimentação&select=id    headers=${headers}
    ${category_id}=    Set Variable    ${resp.json()[0]}[id]

    ${body}=    Create Dictionary    name=Alimentação Hackeada
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/categories?id=eq.${category_id}    headers=${headers}    json=${body}
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/categories?id=eq.${category_id}&select=name    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[name]    Alimentação

Usuario Comum Nao Consegue Apagar Categoria Global
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/categories?name=eq.Transporte&select=id    headers=${headers}
    ${category_id}=    Set Variable    ${resp.json()[0]}[id]

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/categories?id=eq.${category_id}    headers=${headers}
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/categories?id=eq.${category_id}&select=id    headers=${headers}
    Length Should Be    ${resp.json()}    1


*** Keywords ***
Setup Categories Test User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Categorias API QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    Set Suite Variable    ${TOKEN}    ${session}[access_token]

    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers}
    Set Suite Variable    ${WORKSPACE_ID}    ${resp.json()[0]}[id]

    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Categorias QA    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body}
    Set Suite Variable    ${ACCOUNT_ID}    ${resp.json()}

    ${email_b}=    Random Test Email
    ${user_b}=    Create Confirmed User    ${email_b}    senha123456    full_name=Categorias API QA B
    Set Suite Variable    ${USER_B_ID}    ${user_b}[id]
    ${session_b}=    Sign In    ${email_b}    senha123456
    Set Suite Variable    ${USER_B_TOKEN}    ${session_b}[access_token]

Teardown Test User
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}
    IF    $USER_B_ID is not None    Delete User    ${USER_B_ID}

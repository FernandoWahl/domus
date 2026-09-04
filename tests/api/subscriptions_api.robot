*** Settings ***
Documentation    Testes de API da lógica de assinaturas recorrentes: RPC
...              process_subscriptions() — GAP CONHECIDO: não tem NENHUM cron
...              agendando essa função (só existe o cron de cleanup-chat), então
...              hoje ela só roda se alguém chamar manualmente via RPC/SQL.
...              Testado direto via RPC pra provar que a lógica em si funciona.
Resource         ../resources/common.resource
Library          DateTime
Suite Setup       Setup Subscriptions Test Users
Suite Teardown    Teardown Two Isolated Users


*** Variables ***
${USER_A_ID}         ${NONE}
${USER_B_ID}          ${NONE}
${USER_A_TOKEN}       ${NONE}
${USER_B_TOKEN}       ${NONE}
${WORKSPACE_A_ID}     ${NONE}
${WORKSPACE_B_ID}     ${NONE}
${ACCOUNT_A_ID}       ${NONE}


*** Test Cases ***
Tela De Assinaturas Carrega Vazia Para Workspace Novo
    [Documentation]    Smoke de UI simples (sem interação com dropdowns
    ...                complexos, que se provaram frágeis em headless — ver
    ...                nota em tests/ui/transactions.robot).
    Open Domus Browser
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Sub UI QA
    Login Via UI    ${email}    senha123456
    Go To    ${BASE_URL}/subscriptions
    Wait For Elements State    text=Nenhuma assinatura encontrada    visible
    Close Domus Browser
    Delete User    ${user}[id]

Process Subscriptions Gera Transacao E Avanca Next Due Date
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${sub}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    name=Netflix QA    amount=39.90
    ...    account_id=${ACCOUNT_A_ID}    frequency=monthly    next_due_date=2026-01-10
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/subscriptions    headers=${headers}    json=${sub}
    ...    expected_status=any
    Status Should Be    201    ${resp}

    ${empty}=    Create Dictionary
    POST    ${SUPABASE_URL}/rest/v1/rpc/process_subscriptions    headers=${headers}    json=${empty}

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transactions?workspace_id=eq.${WORKSPACE_A_ID}&merchant_name=eq.Netflix QA&select=amount,type,date,search_text
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    1
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    39.9
    Should Be Equal As Strings    ${resp.json()[0]}[type]    expense
    Should Contain    ${resp.json()[0]}[date]    2026-01-10
    Should Contain    ${resp.json()[0]}[search_text]    Assinatura Recorrente

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/subscriptions?workspace_id=eq.${WORKSPACE_A_ID}&name=eq.Netflix QA&select=next_due_date
    ...    headers=${headers}
    Should Contain    ${resp.json()[0]}[next_due_date]    2026-02-10

Process Subscriptions Nao Processa Assinatura Com Vencimento No Futuro
    [Documentation]    Assinatura com next_due_date claramente no futuro (hoje + 10
    ...                dias) não deve gerar transação nem ter a data alterada.
    ...                (A assinatura "Netflix QA" do teste anterior não serve pra
    ...                essa checagem porque seu next_due_date, mesmo já avançado
    ...                um mês, ainda cai no passado neste ambiente de teste — cada
    ...                chamada avança só 1 período por vez, então ela seria
    ...                reprocessada de novo, o que é comportamento correto, não bug.)
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${future_date}=    Get Current Date    increment=10 days    result_format=%Y-%m-%d
    ${sub}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    name=Assinatura Futura QA    amount=10
    ...    account_id=${ACCOUNT_A_ID}    frequency=monthly    next_due_date=${future_date}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/subscriptions    headers=${headers}    json=${sub}    expected_status=any
    Status Should Be    201    ${resp}

    ${empty}=    Create Dictionary
    POST    ${SUPABASE_URL}/rest/v1/rpc/process_subscriptions    headers=${headers}    json=${empty}

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transactions?workspace_id=eq.${WORKSPACE_A_ID}&merchant_name=eq.Assinatura Futura QA&select=id
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    0

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/subscriptions?workspace_id=eq.${WORKSPACE_A_ID}&name=eq.Assinatura Futura QA&select=next_due_date
    ...    headers=${headers}
    Should Contain    ${resp.json()[0]}[next_due_date]    ${future_date}

Usuario B Nao Le Edita Ou Apaga Assinatura De A Via REST Direto
    [Documentation]    RLS de "subscriptions" nunca tinha sido exercitada com
    ...                REST direto — só a RPC process_subscriptions (que já
    ...                confirma isolamento no teste acima).
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${sub}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    name=Assinatura Isolamento QA    amount=15
    ...    account_id=${ACCOUNT_A_ID}    frequency=monthly    next_due_date=2026-03-10
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/subscriptions    headers=${headers_a}    json=${sub}    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/subscriptions?name=eq.Assinatura Isolamento QA&select=id    headers=${headers_a}
    ${sub_id}=    Set Variable    ${resp.json()[0]}[id]

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/subscriptions?id=eq.${sub_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${patch}=    Create Dictionary    name=Hackeada Pela B
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/subscriptions?id=eq.${sub_id}    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/subscriptions?id=eq.${sub_id}&select=name    headers=${headers_a}
    Should Be Equal As Strings    ${resp.json()[0]}[name]    Assinatura Isolamento QA

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/subscriptions?id=eq.${sub_id}    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/subscriptions?id=eq.${sub_id}&select=id    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

Process Subscriptions Rodado Por Usuario A Nao Processa Assinatura De B
    [Documentation]    process_subscriptions() é SECURITY INVOKER (sem SET ROLE
    ...                nem SECURITY DEFINER) — quando A chama, o `select * from
    ...                subscriptions` roda com a RLS de A, então nem enxerga as
    ...                assinaturas de B. Confirma que não há vazamento aqui
    ...                (diferente da classe de vulnerabilidade achada em
    ...                upsert_account/create_credit_card_complete).
    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/accounts?workspace_id=eq.${WORKSPACE_B_ID}&select=id    headers=${headers_b}
    ${account_b_id}=    Set Variable    ${NONE}
    IF    len($resp.json()) == 0
        ${body_acc_b}=    Create Dictionary
        ...    p_id=${NONE}    p_name=Conta B Sub QA    p_type=checking
        ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
        ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
        ...    p_workspace_id=${WORKSPACE_B_ID}
        ${resp_acc_b}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers_b}    json=${body_acc_b}
        ${account_b_id}=    Set Variable    ${resp_acc_b.json()}
    ELSE
        ${account_b_id}=    Set Variable    ${resp.json()[0]}[id]
    END

    ${sub_b}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_B_ID}    name=Spotify B QA    amount=19.90
    ...    account_id=${account_b_id}    frequency=monthly    next_due_date=2026-01-05
    POST    ${SUPABASE_URL}/rest/v1/subscriptions    headers=${headers_b}    json=${sub_b}

    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${empty}=    Create Dictionary
    POST    ${SUPABASE_URL}/rest/v1/rpc/process_subscriptions    headers=${headers_a}    json=${empty}

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/subscriptions?workspace_id=eq.${WORKSPACE_B_ID}&name=eq.Spotify B QA&select=next_due_date
    ...    headers=${headers_b}
    Should Contain    ${resp.json()[0]}[next_due_date]    2026-01-05


*** Keywords ***
Setup Subscriptions Test Users
    Setup Two Isolated Users
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    Set Suite Variable    ${WORKSPACE_A_ID}    ${resp.json()[0]}[id]

    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Sub QA    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers_a}    json=${body}
    Set Suite Variable    ${ACCOUNT_A_ID}    ${resp.json()}

*** Settings ***
Documentation    Segurança: isolamento multi-tenant via RLS entre workspaces
...              de usuários diferentes. Cada teste cria 2 usuários isolados
...              (via Admin API, cada um ganha workspace próprio pelo trigger
...              handle_new_user) e verifica que um não enxerga/edita dado do
...              outro.
Resource         ../resources/common.resource
Suite Setup       Setup Two Isolated Users
Suite Teardown    Teardown Two Isolated Users


*** Variables ***
${USER_A_ID}         ${NONE}
${USER_B_ID}          ${NONE}
${USER_A_TOKEN}       ${NONE}
${USER_B_TOKEN}       ${NONE}
${WORKSPACE_B_ID}     ${NONE}


*** Test Cases ***
Usuario So Enxerga O Proprio Workspace Via REST
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id,name    headers=${headers}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    1

Usuario Nao Consegue Ler Workspace De Outro Usuario Por ID
    [Documentation]    RLS deve retornar lista vazia (não erro) — é assim que
    ...                Postgres RLS filtra SELECT, não com 403.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?id=eq.${WORKSPACE_B_ID}    headers=${headers}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

Usuario Nao Consegue Se Auto Promover A Membro De Outro Workspace
    [Documentation]    workspace_members só aceita INSERT de service_role
    ...                (policy_workspace_members_insert) — nem o próprio dono
    ...                pode inserir membro via client, só via trigger/Admin.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary    workspace_id=${WORKSPACE_B_ID}    user_id=${USER_A_ID}    role=admin
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/workspace_members    headers=${headers}    json=${body}    expected_status=any
    Status Should Not Be    201    ${resp}

Usuario Nao Consegue Criar Transacao No Workspace De Outro
    [Documentation]    INSERT em transactions exige workspace_id IN (workspaces do usuário) — tentar
    ...                gravar uma despesa no workspace do outro usuário deve falhar.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_B_ID}
    ...    amount=100
    ...    type=expense
    ...    merchant_name=Invasao Teste
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${body}    expected_status=any
    Status Should Not Be    201    ${resp}

Get Balance Before Date Rejeita Workspace Alheio (Regressao Do Fix)
    [Documentation]    ACHADO NESTE AUDIT, CORRIGIDO (migration 20260904160000):
    ...                get_balance_before_date é SECURITY DEFINER e não checava
    ...                is_workspace_member internamente (diferente de
    ...                get_monthly_category_spending, que já checava). Fix
    ...                adiciona o mesmo check usado nas outras RPCs.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary    p_workspace_id=${WORKSPACE_B_ID}    p_date=2030-01-01T00:00:00Z
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_balance_before_date    headers=${headers}    json=${body}
    ...    expected_status=any
    Status Should Not Be    200    ${resp}

Get Balances For Month Rejeita Workspace Alheio (Regressao Do Fix)
    [Documentation]    Mesma classe de get_balance_before_date, mas esta FOI
    ...                corrigida (migration 20260904150000): agora checa
    ...                is_workspace_member(p_workspace_id) antes de retornar
    ...                qualquer linha. Usuário A passando o workspace de B deve
    ...                receber erro (não 200 com dado vazado).
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary    p_month=2030-01-01T00:00:00Z    p_workspace_id=${WORKSPACE_B_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_balances_for_month    headers=${headers}    json=${body}
    ...    expected_status=any
    Status Should Not Be    200    ${resp}

Usuario Nao Le Mais Profile De Quem Nao Compartilha Workspace (Regressao Do Fix)
    [Documentation]    ACHADO NESTE AUDIT, CORRIGIDO (migration 20260904160000):
    ...                a policy de SELECT em profiles era `using (true)` — sem
    ...                NENHUMA checagem de workspace/membership. Qualquer
    ...                usuário autenticado lia nome completo e e-mail de
    ...                QUALQUER outro usuário do sistema. Fix: SELECT agora
    ...                exige ser o próprio perfil OU compartilhar pelo menos 1
    ...                workspace com o dono do perfil (mantém telas que
    ...                mostram nome de membros do mesmo workspace funcionando).
    ...                Usuário A e B aqui são 100% isolados (workspaces
    ...                diferentes) — A não deve mais conseguir ler o perfil de B.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/profiles?id=eq.${USER_B_ID}&select=id,full_name,email    headers=${headers}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

Get Budget Status Rejeita Workspace Alheio (Regressao Do Fix)
    [Documentation]    Mesma classe, também corrigida (migration 20260904150000).
    ...                Diferença: get_budget_status também é chamada pela edge
    ...                function chat via service_role (que já valida membership
    ...                antes) — o fix deixa service_role passar e só bloqueia
    ...                usuário autenticado comum tentando ler orçamento alheio
    ...                direto via REST.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary    filter_workspace_id=${WORKSPACE_B_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_budget_status    headers=${headers}    json=${body}
    ...    expected_status=any
    Status Should Not Be    200    ${resp}

Usuario Consegue Ler Profile De Membro Do Mesmo Workspace
    [Documentation]    Confirma que o fix não quebrou a leitura legítima:
    ...                se A e B passam a compartilhar um workspace, A deve
    ...                conseguir ler o perfil de B normalmente. Roda por último
    ...                de propósito (muda estado compartilhado: B vira membro
    ...                do workspace de A) pra não interferir nos testes de
    ...                isolamento acima.
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    ${workspace_a_id}=    Set Variable    ${resp.json()[0]}[id]

    Add Workspace Member    ${workspace_a_id}    ${USER_B_ID}    member

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/profiles?id=eq.${USER_B_ID}&select=id,full_name    headers=${headers_a}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    1

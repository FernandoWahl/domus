*** Settings ***
Documentation    Testes de API dos triggers de workspaces: limite de 3 por
...              owner (check_workspace_limit) e proteção contra apagar o
...              último workspace (prevent_delete_last_workspace). Também
...              confirma o role correto do dono ('owner', não 'admin' —
...              bug real corrigido nesta sessão, ver PLANO_DE_TESTES.md).
Resource         ../resources/common.resource
Suite Setup       Setup Test User
Suite Teardown    Teardown Test User


*** Variables ***
${TEST_USER_ID}    ${NONE}
${TOKEN}            ${NONE}
${USER_B_ID}        ${NONE}
${USER_B_TOKEN}     ${NONE}
${WORKSPACE_B_ID}   ${NONE}


*** Test Cases ***
Dono Do Workspace Tem Role Owner Nao Admin
    [Documentation]    Regressão: handle_new_workspace_owner() já teve um bug
    ...                onde o dono ganhava role='admin' — quebrava tanto o
    ...                contador "N/3 espaços próprios" quanto os botões editar/
    ...                excluir em MySpaces.vue, e a hierarquia owner>admin em
    ...                Members.vue. Corrigido pra 'owner'.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspace_members?select=role    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[role]    owner

Usuario Nao Consegue Editar Ou Apagar Workspace De Outro Usuario
    [Documentation]    RLS de "workspaces" (UPDATE exige owner/admin, DELETE
    ...                exige owner_id = self) nunca tinha sido exercitada
    ...                cross-tenant — só via trigger (limite de 3, não apagar
    ...                último), sempre no PRÓPRIO workspace do usuário.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${patch}=    Create Dictionary    name=Hackeado Pelo A
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/workspaces?id=eq.${WORKSPACE_B_ID}    headers=${headers}    json=${patch}
    Status Should Be    204    ${resp}

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?id=eq.${WORKSPACE_B_ID}&select=name    headers=${headers_b}
    Should Not Be Equal As Strings    ${resp.json()[0]}[name]    Hackeado Pelo A

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/workspaces?id=eq.${WORKSPACE_B_ID}    headers=${headers}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?id=eq.${WORKSPACE_B_ID}&select=id    headers=${headers_b}
    Length Should Be    ${resp.json()}    1

Criar Quarto Workspace E Rejeitado Pelo Trigger De Limite
    ${headers}=    Create Supabase Session    ${TOKEN}
    FOR    ${i}    IN RANGE    2
        ${body}=    Create Dictionary    name=Workspace Extra ${i}    owner_id=${TEST_USER_ID}
        POST    ${SUPABASE_URL}/rest/v1/workspaces    headers=${headers}    json=${body}
    END

    ${body}=    Create Dictionary    name=Workspace Quarto    owner_id=${TEST_USER_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/workspaces    headers=${headers}    json=${body}    expected_status=any
    Status Should Not Be    201    ${resp}
    Should Contain    ${resp.text}    Limite de workspaces atingido

Apagar Ultimo Workspace Do Owner E Rejeitado Pelo Trigger
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?owner_id=eq.${TEST_USER_ID}&select=id    headers=${headers}
    ${ids}=    Set Variable    ${resp.json()}

    FOR    ${ws}    IN    @{ids}[1:]
        DELETE    url=${SUPABASE_URL}/rest/v1/workspaces?id=eq.${ws}[id]    headers=${headers}
    END

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?owner_id=eq.${TEST_USER_ID}&select=id    headers=${headers}
    Length Should Be    ${resp.json()}    1
    ${last_id}=    Set Variable    ${resp.json()[0]}[id]

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/workspaces?id=eq.${last_id}    headers=${headers}    expected_status=any
    Status Should Not Be    204    ${resp}
    Should Contain    ${resp.text}    único workspace


*** Keywords ***
Setup Test User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=MySpaces API QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    Set Suite Variable    ${TOKEN}    ${session}[access_token]

    ${email_b}=    Random Test Email
    ${user_b}=    Create Confirmed User    ${email_b}    senha123456    full_name=MySpaces API QA B
    Set Suite Variable    ${USER_B_ID}    ${user_b}[id]
    ${session_b}=    Sign In    ${email_b}    senha123456
    Set Suite Variable    ${USER_B_TOKEN}    ${session_b}[access_token]
    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_b}
    Set Suite Variable    ${WORKSPACE_B_ID}    ${resp.json()[0]}[id]

Teardown Test User
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}
    IF    $USER_B_ID is not None    Delete User    ${USER_B_ID}

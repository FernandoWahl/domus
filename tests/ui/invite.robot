*** Settings ***
Documentation    Testes de UI do fluxo de convite (/invite): convite de um
...              usuário NOVO (que ainda não existe) via edge function
...              manage-members (action=invite) → e-mail via Mailpit → aceitar
...              convite → confirma que virou membro do workspace. O caso de
...              usuário JÁ existente está coberto em tests/api/members_api.robot.
...              Requer supabase functions serve rodando.
Resource         ../resources/common.resource
Suite Setup       Setup Owner With Workspace
Suite Teardown    Teardown Owner


*** Variables ***
${OWNER_ID}          ${NONE}
${OWNER_TOKEN}        ${NONE}
${WORKSPACE_ID}       ${NONE}
${INVITE_EMAIL}       ${NONE}


*** Test Cases ***
Acesso Nao Autenticado A Invite Redireciona Pro Signin
    Open Domus Browser
    Go To    ${BASE_URL}/invite?workspace=${WORKSPACE_ID}&role=member
    Wait Until Path Is    /signin
    Close Domus Browser

Convite De Usuario Novo Ate Virar Membro Do Workspace
    [Documentation]    A edge function monta o redirectTo do convite a partir
    ...                do header Origin da requisição (req.headers.get('origin')).
    ...                No app real, isso vem naturalmente do fetch() feito pelo
    ...                browser (Members.vue). Pra reproduzir fielmente, o teste
    ...                manda o mesmo header Origin que o browser real mandaria.
    ${headers}=    Create Supabase Session    ${OWNER_TOKEN}
    Collections.Set To Dictionary    ${headers}    Origin=${BASE_URL}
    ${body}=    Create Dictionary
    ...    action=invite    workspace_id=${WORKSPACE_ID}    email=${INVITE_EMAIL}    role=member
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/manage-members    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}

    ${message}=    Wait For Mailpit Message    ${INVITE_EMAIL}    timeout=10
    ${link}=    Get Confirmation Link    ${message}[ID]

    Open Domus Browser
    Go To    ${link}
    Wait For Elements State    h1:text("Aceitar Convite")    visible    timeout=15s

    Fill Text    input[placeholder="Digite seu nome completo"]    Convidado QA
    Fill Text    input[placeholder="Digite sua senha"]    senhaConvite123
    Fill Text    input[placeholder="Confirme sua senha"]    senhaConvite123
    Click    button[type="submit"]

    Wait Until Path Is    /dashboard
    Close Domus Browser

    ${list_body}=    Create Dictionary    action=list    workspace_id=${WORKSPACE_ID}
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/manage-members    headers=${headers}    json=${list_body}
    ${emails}=    Create List
    FOR    ${u}    IN    @{resp.json()}[users]
        Collections.Append To List    ${emails}    ${u}[email]
    END
    List Should Contain Value    ${emails}    ${INVITE_EMAIL}


*** Keywords ***
Setup Owner With Workspace
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Invite Owner QA
    Set Suite Variable    ${OWNER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    Set Suite Variable    ${OWNER_TOKEN}    ${session}[access_token]

    ${headers}=    Create Supabase Session    ${OWNER_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers}
    Set Suite Variable    ${WORKSPACE_ID}    ${resp.json()[0]}[id]

    ${invite_email}=    Random Test Email
    Set Suite Variable    ${INVITE_EMAIL}    ${invite_email}

Teardown Owner
    IF    $OWNER_ID is not None    Delete User    ${OWNER_ID}

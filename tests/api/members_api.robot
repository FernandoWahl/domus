*** Settings ***
Documentation    Testes de API da edge function manage-members: listar,
...              convidar (usuário existente), remover, ban/unban. Requer
...              `supabase functions serve` rodando.
Resource         ../resources/common.resource
Suite Setup       Setup Members Test Users
Suite Teardown    Teardown Two Isolated Users


*** Variables ***
${USER_A_ID}         ${NONE}
${USER_B_ID}          ${NONE}
${USER_A_TOKEN}       ${NONE}
${USER_B_TOKEN}       ${NONE}
${WORKSPACE_A_ID}     ${NONE}


*** Test Cases ***
List Retorna Apenas O Owner Para Workspace Recem Criado
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary    action=list    workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/manage-members    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}[users]    1
    Should Be Equal As Strings    ${resp.json()}[users][0][id]    ${USER_A_ID}

Invite Usuario Existente Adiciona Como Membro
    [Documentation]    Verifica via a própria action "list" da edge function
    ...                (não via SELECT direto em workspace_members — a RLS
    ...                dessa tabela só deixa cada usuário ver a PRÓPRIA linha,
    ...                então mesmo o owner não enxergaria a linha do membro
    ...                recém-adicionado numa query direta).
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/auth/v1/user    headers=${headers_b}
    ${email_b}=    Set Variable    ${resp.json()}[email]

    ${body}=    Create Dictionary
    ...    action=invite    workspace_id=${WORKSPACE_A_ID}    email=${email_b}    role=member
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/manage-members    headers=${headers_a}    json=${body}
    Status Should Be    200    ${resp}

    ${list_body}=    Create Dictionary    action=list    workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/manage-members    headers=${headers_a}    json=${list_body}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}[users]    2

Membro Comum Nao Consegue Remover Outro Membro
    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${body}=    Create Dictionary
    ...    action=remove    workspace_id=${WORKSPACE_A_ID}    user_id=${USER_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/manage-members    headers=${headers_b}    json=${body}    expected_status=any
    Status Should Be    403    ${resp}

Membro Comum Consegue Sair Do Proprio Workspace (Auto Remocao)
    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${body}=    Create Dictionary
    ...    action=remove    workspace_id=${WORKSPACE_A_ID}    user_id=${USER_B_ID}
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/manage-members    headers=${headers_b}    json=${body}
    Status Should Be    200    ${resp}

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/workspace_members?workspace_id=eq.${WORKSPACE_A_ID}&user_id=eq.${USER_B_ID}&select=user_id
    ...    headers=${headers_b}
    Length Should Be    ${resp.json()}    0

Update Role Promove Membro Via Edge Function (Regressao Do Fix)
    [Documentation]    ACHADO NESTE AUDIT, CORRIGIDO: updateMemberRole() em
    ...                Members.vue fazia um UPDATE direto na tabela
    ...                workspace_members pelo cliente — mas a policy
    ...                workspace_members_update exige auth.role() =
    ...                'service_role', que nenhum usuário autenticado comum
    ...                tem. A edge function manage-members não tinha nenhuma
    ...                action pra trocar role (só list/invite/remove/ban/
    ...                unban). Fix: action 'update_role' nova (roda com
    ...                service_role, reusa a checagem de permissão owner/admin
    ...                já existente na function) + Members.vue trocado pra
    ...                chamar essa action em vez do update direto. B já saiu
    ...                do workspace no teste anterior — recoloca ele como
    ...                membro pra este teste ficar independente de ordem.
    Add Workspace Member    ${WORKSPACE_A_ID}    ${USER_B_ID}    member

    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    action=update_role    workspace_id=${WORKSPACE_A_ID}    user_id=${USER_B_ID}    role=admin
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/manage-members    headers=${headers_a}    json=${body}
    Status Should Be    200    ${resp}

    ${list_body}=    Create Dictionary    action=list    workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/manage-members    headers=${headers_a}    json=${list_body}
    ${b_entry}=    Set Variable    ${NONE}
    FOR    ${u}    IN    @{resp.json()}[users]
        IF    "${u}[id]" == "${USER_B_ID}"
            ${b_entry}=    Set Variable    ${u}
        END
    END
    Should Not Be Equal    ${b_entry}    ${NONE}
    Should Be Equal As Strings    ${b_entry}[role]    admin

Update Role Recusa Alterar Papel Do Proprietario
    [Documentation]    Regra de negócio nova junto do fix: o papel de owner
    ...                não pode ser alterado por esta action (só existe 1 por
    ...                workspace, definido na criação) — nem pra virar owner,
    ...                nem pra sair de owner.
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    action=update_role    workspace_id=${WORKSPACE_A_ID}    user_id=${USER_A_ID}    role=admin
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/manage-members    headers=${headers_a}    json=${body}    expected_status=any
    Status Should Be    400    ${resp}


*** Keywords ***
Setup Members Test Users
    Setup Two Isolated Users
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    Set Suite Variable    ${WORKSPACE_A_ID}    ${resp.json()[0]}[id]

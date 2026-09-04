*** Settings ***
Library    Browser
Library    RequestsLibrary
Library    Collections
Library    String
Library    ../resources/supabase_admin.py


*** Variables ***
${BASE_URL}                 %{APP_BASE_URL=http://localhost:5174}
${SUPABASE_URL}              %{SUPABASE_URL=http://127.0.0.1:54321}
${ANON_KEY}                  eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0
${MAILPIT_URL}                %{MAILPIT_URL=http://127.0.0.1:54324}
${BROWSER}                   chromium
${HEADLESS}                  ${True}


*** Keywords ***
Open Domus Browser
    New Browser    browser=${BROWSER}    headless=${HEADLESS}
    New Context    viewport={'width': 1440, 'height': 900}
    New Page    ${BASE_URL}

Close Domus Browser
    Close Browser

Random Test Email
    [Documentation]    Gera um e-mail único por execução pra não colidir entre runs.
    ${uuid}=    Evaluate    str(uuid.uuid4())[:8]    modules=uuid
    RETURN    teste-${uuid}@domus.local

Create Supabase Session
    [Documentation]    Monta os headers padrão de uma requisição autenticada (anon key + Bearer do usuário).
    [Arguments]    ${access_token}
    ${headers}=    Create Dictionary
    ...    apikey=${ANON_KEY}
    ...    Authorization=Bearer ${access_token}
    ...    Content-Type=application/json
    RETURN    ${headers}

Anon Headers
    ${headers}=    Create Dictionary
    ...    apikey=${ANON_KEY}
    ...    Content-Type=application/json
    RETURN    ${headers}

Status Should Not Be
    [Documentation]    RequestsLibrary só tem "Status Should Be" (igualdade) —
    ...                esta keyword cobre o caso oposto (usado nos testes de
    ...                segurança pra afirmar "isso NÃO pode ter dado certo").
    [Arguments]    ${unwanted_status}    ${response}
    Should Not Be Equal As Integers    ${response.status_code}    ${unwanted_status}

Wait Until Path Is Not
    [Documentation]    Espera a URL da página sair de um path específico —
    ...                usado depois de ações que redirecionam (ex: login).
    [Arguments]    ${unwanted_path}    ${timeout}=10s
    Wait Until Keyword Succeeds    ${timeout}    0.2s    Path Should Not Be    ${unwanted_path}

Wait Until Path Is
    [Documentation]    Espera a URL da página chegar num path específico.
    [Arguments]    ${wanted_path}    ${timeout}=10s
    Wait Until Keyword Succeeds    ${timeout}    0.2s    Path Should Be    ${wanted_path}

Path Should Not Be
    [Arguments]    ${path}
    ${url}=    Get Url
    Should Not Contain    ${url}    ${path}

Path Should Be
    [Arguments]    ${path}
    ${url}=    Get Url
    Should Contain    ${url}    ${path}

Login Via UI
    [Documentation]    Faz login pela tela /signin e espera sair dela — e
    ...                espera o workspace ficar pronto no localStorage antes
    ...                de devolver o controle (WorkspaceSelector auto-seleciona
    ...                o único workspace do usuário de forma assíncrona no
    ...                primeiro mount do AdminLayout; navegar/recarregar antes
    ...                disso deixa componentes que dependem de currentWorkspace
    ...                — como o TransactionModal — com dados vazios pra sempre,
    ...                já que eles não re-tentam o fetch quando o workspace chega).
    [Arguments]    ${email}    ${password}
    Go To    ${BASE_URL}/signin
    Wait For Elements State    id=email    visible
    Wait Until Keyword Succeeds    5s    0.2s    Field Should Have Value    id=email    ${email}
    Wait Until Keyword Succeeds    5s    0.2s    Field Should Have Value    id=password    ${password}
    Click    button[type="submit"]
    Wait Until Path Is Not    /signin
    Wait Until Keyword Succeeds    10s    0.2s    Active Workspace Should Be Set

Field Should Have Value
    [Documentation]    Preenche (ou reforça) um campo e confirma que o valor
    ...                realmente ficou setado antes de seguir — sob carga (várias
    ...                suítes rodando em sequência, muitos contextos de browser),
    ...                Fill Text ocasionalmente perde a corrida contra o form
    ...                ainda montando, deixando o campo vazio no submit (GoTrue
    ...                rejeitava com "400: missing email or phone").
    [Arguments]    ${selector}    ${expected}
    Fill Text    ${selector}    ${expected}
    ${value}=    Get Property    ${selector}    value
    Should Be Equal As Strings    ${value}    ${expected}

Active Workspace Should Be Set
    ${value}=    Local Storage Get Item    activeWorkspace
    Should Not Be Equal    ${value}    ${NONE}

Setup Two Isolated Users
    [Documentation]    Cria 2 usuários confirmados, cada um com seu próprio
    ...                workspace (via trigger handle_new_user), e expõe
    ...                USER_A_ID/USER_B_ID/USER_A_TOKEN/USER_B_TOKEN/WORKSPACE_B_ID
    ...                como suite variables. Usado por testes de isolamento
    ...                multi-tenant que precisam de 2 contas independentes.
    ${email_a}=    Random Test Email
    ${email_b}=    Random Test Email
    ${user_a}=    Create Confirmed User    ${email_a}    senha123456    full_name=Usuario A
    ${user_b}=    Create Confirmed User    ${email_b}    senha123456    full_name=Usuario B
    Set Suite Variable    ${USER_A_ID}    ${user_a}[id]
    Set Suite Variable    ${USER_B_ID}    ${user_b}[id]

    ${session_a}=    Sign In    ${email_a}    senha123456
    ${session_b}=    Sign In    ${email_b}    senha123456
    Set Suite Variable    ${USER_A_TOKEN}    ${session_a}[access_token]
    Set Suite Variable    ${USER_B_TOKEN}    ${session_b}[access_token]

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_b}
    Set Suite Variable    ${WORKSPACE_B_ID}    ${resp.json()[0]}[id]

Teardown Two Isolated Users
    IF    $USER_A_ID is not None    Delete User    ${USER_A_ID}
    IF    $USER_B_ID is not None    Delete User    ${USER_B_ID}

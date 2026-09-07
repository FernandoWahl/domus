*** Settings ***
Documentation    Testes de isolamento por workspace do bucket "receipts" via RLS
...              de storage.objects (migration 20260905020000). Bate direto na
...              API de Storage do Supabase, sem passar pela UI — cobre
...              exatamente o motivo de reescrever as policies antigas: select
...              só liberava pro "owner" (quem fez upload — um segundo membro
...              do MESMO workspace nunca via o recibo de outra pessoa da
...              família) e insert não checava workspace nenhum (qualquer
...              autenticado gravava em qualquer path).
Resource         ../resources/common.resource
Suite Setup       Setup Receipts Test Users
Suite Teardown    Teardown Receipts Test Users


*** Variables ***
${USER_A_ID}         ${NONE}
${USER_B_ID}         ${NONE}
${USER_A2_ID}        ${NONE}
${USER_A_TOKEN}      ${NONE}
${USER_B_TOKEN}      ${NONE}
${USER_A2_TOKEN}     ${NONE}
${WORKSPACE_A_ID}    ${NONE}
${WORKSPACE_B_ID}    ${NONE}
${FAKE_RECEIPT}      conteudo de teste do recibo


*** Test Cases ***
Upload E Leitura Respeitam Isolamento Por Workspace
    [Documentation]    A faz upload dentro do path do próprio workspace. A lê
    ...                de volta (dono). A2, segundo membro do MESMO workspace,
    ...                também lê — prova que a correção (checar workspace, não
    ...                owner) funciona. B, de um workspace DIFERENTE, é
    ...                bloqueado mesmo sabendo o path exato.
    ${headers_a}=    Create Storage Headers    ${USER_A_TOKEN}
    ${path}=    Set Variable    ${WORKSPACE_A_ID}/fake-tx-1/recibo.txt
    ${resp}=    POST    ${SUPABASE_URL}/storage/v1/object/receipts/${path}
    ...    headers=${headers_a}    data=${FAKE_RECEIPT}
    Status Should Be    200    ${resp}

    ${resp}=    GET    ${SUPABASE_URL}/storage/v1/object/authenticated/receipts/${path}    headers=${headers_a}
    Status Should Be    200    ${resp}
    Should Be Equal As Strings    ${resp.text}    ${FAKE_RECEIPT}

    ${headers_a2}=    Create Storage Headers    ${USER_A2_TOKEN}
    ${resp}=    GET    ${SUPABASE_URL}/storage/v1/object/authenticated/receipts/${path}    headers=${headers_a2}
    Status Should Be    200    ${resp}
    Should Be Equal As Strings    ${resp.text}    ${FAKE_RECEIPT}

    ${headers_b}=    Create Storage Headers    ${USER_B_TOKEN}
    ${resp}=    GET    ${SUPABASE_URL}/storage/v1/object/authenticated/receipts/${path}    headers=${headers_b}
    ...    expected_status=any
    Status Should Not Be    200    ${resp}

Upload Rejeitado Fora Do Proprio Workspace
    [Documentation]    ACHADO CORRIGIDO: a policy antiga de insert liberava
    ...                upload pra qualquer autenticado em qualquer path — B
    ...                conseguia gravar arquivo dentro do workspace de A.
    ${headers_b}=    Create Storage Headers    ${USER_B_TOKEN}
    ${path}=    Set Variable    ${WORKSPACE_A_ID}/fake-tx-invasao/recibo.txt
    ${resp}=    POST    ${SUPABASE_URL}/storage/v1/object/receipts/${path}
    ...    headers=${headers_b}    data=hackeado    expected_status=any
    Status Should Not Be    200    ${resp}

Delete Restrito Ao Workspace Do Arquivo
    ${headers_a}=    Create Storage Headers    ${USER_A_TOKEN}
    ${path}=    Set Variable    ${WORKSPACE_A_ID}/fake-tx-2/recibo.txt
    ${resp}=    POST    ${SUPABASE_URL}/storage/v1/object/receipts/${path}
    ...    headers=${headers_a}    data=${FAKE_RECEIPT}
    Status Should Be    200    ${resp}

    ${headers_b}=    Create Storage Headers    ${USER_B_TOKEN}
    ${resp}=    DELETE    ${SUPABASE_URL}/storage/v1/object/receipts/${path}
    ...    headers=${headers_b}    expected_status=any
    Status Should Not Be    200    ${resp}

    ${resp}=    GET    ${SUPABASE_URL}/storage/v1/object/authenticated/receipts/${path}    headers=${headers_a}
    Status Should Be    200    ${resp}

    ${resp}=    DELETE    ${SUPABASE_URL}/storage/v1/object/receipts/${path}    headers=${headers_a}
    Status Should Be    200    ${resp}


*** Keywords ***
Setup Receipts Test Users
    Setup Two Isolated Users
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    Set Suite Variable    ${WORKSPACE_A_ID}    ${resp.json()[0]}[id]

    ${email_a2}=    Random Test Email
    ${user_a2}=    Create Confirmed User    ${email_a2}    senha123456    full_name=Membro A2
    Set Suite Variable    ${USER_A2_ID}    ${user_a2}[id]
    Add Workspace Member    ${WORKSPACE_A_ID}    ${USER_A2_ID}    member
    ${session_a2}=    Sign In    ${email_a2}    senha123456
    Set Suite Variable    ${USER_A2_TOKEN}    ${session_a2}[access_token]

Teardown Receipts Test Users
    IF    $USER_A2_ID is not None    Delete User    ${USER_A2_ID}
    Teardown Two Isolated Users

Create Storage Headers
    [Documentation]    Headers pra API de Storage — Content-Type genérico não
    ...                importa pro teste de RLS, só precisa de algum valor.
    [Arguments]    ${access_token}
    ${headers}=    Create Dictionary
    ...    apikey=${ANON_KEY}
    ...    Authorization=Bearer ${access_token}
    ...    Content-Type=text/plain
    RETURN    ${headers}

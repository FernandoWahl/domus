*** Settings ***
Documentation    Testes de API de tags: bloqueio de exclusão de tag em uso
...              (regressão do bug real corrigido nesta sessão — deleteTag()
...              fazia select('id') em transaction_tags, tabela sem coluna id,
...              o que quebrava a exclusão de QUALQUER tag, sempre) e o gap de
...              enforcement: a proteção só existe no client, o FK é ON DELETE
...              CASCADE (não RESTRICT), então a DB sozinha não impede.
Resource         ../resources/common.resource
Suite Setup       Setup Tags Test User
Suite Teardown    Teardown Test User


*** Variables ***
${TEST_USER_ID}      ${NONE}
${TOKEN}              ${NONE}
${WORKSPACE_ID}       ${NONE}
${ACCOUNT_ID}         ${NONE}
${USER_B_ID}          ${NONE}
${USER_B_TOKEN}       ${NONE}


*** Test Cases ***
Query De Uso De Tag Nao Quebra Mais (Regressao Do Bug select id)
    [Documentation]    Regressão: deleteTag() no frontend fazia
    ...                .from('transaction_tags').select('id') — coluna que não
    ...                existe (PK é composta transaction_id+tag_id, sem coluna
    ...                id própria). Isso derrubava a exclusão de QUALQUER tag,
    ...                sempre, com erro 42703 silencioso (só toast genérico pro
    ...                usuário). Corrigido pra select('tag_id'). Este teste
    ...                confirma que a mesma query que o frontend faz agora
    ...                funciona.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${body}=    Create Dictionary    name=tag-regressao    color=#6366f1    workspace_id=${WORKSPACE_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/tags    headers=${headers}    json=${body}    expected_status=any
    Status Should Be    201    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/tags?name=eq.tag-regressao&select=id    headers=${headers}
    ${tag_id}=    Set Variable    ${resp.json()[0]}[id]

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transaction_tags?select=tag_id&tag_id=eq.${tag_id}&limit=1
    ...    headers=${headers}
    Status Should Be    200    ${resp}

Nao Consegue Excluir Tag Em Uso Pelo Fluxo Da UI (Query De Bloqueio)
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${tag}=    Create Dictionary    name=tag-em-uso    color=#6366f1    workspace_id=${WORKSPACE_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/tags    headers=${headers}    json=${tag}    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/tags?name=eq.tag-em-uso&select=id    headers=${headers}
    ${tag_id}=    Set Variable    ${resp.json()[0]}[id]

    ${tx}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    account_id=${ACCOUNT_ID}
    ...    amount=10    type=expense    merchant_name=Transacao Com Tag
    ${resp_tx}=    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${tx}    expected_status=any
    Status Should Be    201    ${resp_tx}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transactions?merchant_name=eq.Transacao Com Tag&select=id    headers=${headers}
    ${transaction_id}=    Set Variable    ${resp.json()[0]}[id]

    ${link}=    Create Dictionary    transaction_id=${transaction_id}    tag_id=${tag_id}
    POST    ${SUPABASE_URL}/rest/v1/transaction_tags    headers=${headers}    json=${link}

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transaction_tags?select=tag_id&tag_id=eq.${tag_id}&limit=1
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    1
    Log    Frontend usaria essa resposta não-vazia pra bloquear a exclusão (checagem só no client, ver teste de FK abaixo).

Usuario B Nao Le Edita Ou Apaga Tag De A Via REST Direto
    [Documentation]    RLS de "tags" nunca tinha sido exercitada cross-tenant —
    ...                só bugs same-workspace eram testados aqui.
    ${headers_a}=    Create Supabase Session    ${TOKEN}
    ${tag}=    Create Dictionary    name=tag-isolamento-qa    color=#6366f1    workspace_id=${WORKSPACE_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/tags    headers=${headers_a}    json=${tag}    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/tags?name=eq.tag-isolamento-qa&select=id    headers=${headers_a}
    ${tag_id}=    Set Variable    ${resp.json()[0]}[id]

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/tags?id=eq.${tag_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${patch}=    Create Dictionary    name=hackeada-pela-b
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/tags?id=eq.${tag_id}    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/tags?id=eq.${tag_id}&select=name    headers=${headers_a}
    Should Be Equal As Strings    ${resp.json()[0]}[name]    tag-isolamento-qa

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/tags?id=eq.${tag_id}    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/tags?id=eq.${tag_id}&select=id    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

FK De transaction_tags Bloqueia Delete De Tag Em Uso (Regressao Do Fix)
    [Documentation]    ACHADO NESTE AUDIT, CORRIGIDO (migration 20260904180000):
    ...                a proteção "não pode excluir tag em uso" existia só no
    ...                código do Tags.vue (checagem antes do DELETE) — a
    ...                constraint real (transaction_tags_tag_id_fkey) era
    ...                ON DELETE CASCADE, não RESTRICT, então um DELETE direto
    ...                (via REST, outra tela, ou script) apagava a tag e o
    ...                vínculo em cascata sem erro. Fix: constraint agora é
    ...                ON DELETE RESTRICT — DELETE direto numa tag em uso falha
    ...                com violação de FK, defesa em profundidade além do
    ...                check client-side (que continua existindo e mostrando
    ...                mensagem amigável no fluxo normal da UI).
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/tags?name=eq.tag-em-uso&select=id    headers=${headers}
    ${tag_id}=    Set Variable    ${resp.json()[0]}[id]

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/tags?id=eq.${tag_id}    headers=${headers}    expected_status=any
    Status Should Not Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/tags?id=eq.${tag_id}&select=id    headers=${headers}
    Length Should Be    ${resp.json()}    1

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transaction_tags?tag_id=eq.${tag_id}&select=tag_id    headers=${headers}
    Length Should Be    ${resp.json()}    1


*** Keywords ***
Setup Tags Test User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Tags API QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    Set Suite Variable    ${TOKEN}    ${session}[access_token]

    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers}
    Set Suite Variable    ${WORKSPACE_ID}    ${resp.json()[0]}[id]

    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Tags QA    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body}
    Set Suite Variable    ${ACCOUNT_ID}    ${resp.json()}

    ${email_b}=    Random Test Email
    ${user_b}=    Create Confirmed User    ${email_b}    senha123456    full_name=Tags API QA B
    Set Suite Variable    ${USER_B_ID}    ${user_b}[id]
    ${session_b}=    Sign In    ${email_b}    senha123456
    Set Suite Variable    ${USER_B_TOKEN}    ${session_b}[access_token]

Teardown Test User
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}
    IF    $USER_B_ID is not None    Delete User    ${USER_B_ID}

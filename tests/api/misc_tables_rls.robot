*** Settings ***
Documentation    Segurança: isolamento cross-tenant nas tabelas de menor uso/
...              risco que nunca tinham teste dedicado (ver
...              tests/PLANO_RLS_SEGURANCA.md, item P2): memories,
...              chat_conversations, chat_messages, budgets, transaction_tags.
...              Todas usam a mesma policy única `using (membership)` pra
...              todas as operações — este arquivo confirma que isso
...              realmente isola A de B em cada uma.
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
Usuario B Nao Le Edita Ou Apaga Memory De A Via REST Direto
    [Documentation]    memories é escrita pelo Cato (save_memory, service_role)
    ...                e pela tela de Configurações (RLS; antes era learn-memory,
    ...                o fix de 04/09) — mas a RLS da tabela em si nunca tinha
    ...                sido exercitada direto via REST.
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    ${workspace_a_id}=    Set Variable    ${resp.json()[0]}[id]

    ${mem}=    Create Dictionary    workspace_id=${workspace_a_id}    content=Memoria Isolamento QA    importance=3
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/memories    headers=${headers_a}    json=${mem}    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/memories?content=eq.Memoria Isolamento QA&select=id    headers=${headers_a}
    ${memory_id}=    Set Variable    ${resp.json()[0]}[id]

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/memories?id=eq.${memory_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${patch}=    Create Dictionary    content=Hackeada Pela B
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/memories?id=eq.${memory_id}    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/memories?id=eq.${memory_id}&select=content    headers=${headers_a}
    Should Be Equal As Strings    ${resp.json()[0]}[content]    Memoria Isolamento QA

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/memories?id=eq.${memory_id}    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/memories?id=eq.${memory_id}&select=id    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

Usuario B Nao Le Ou Apaga Conversa De Chat De A Via REST Direto
    [Documentation]    chat_conversations/chat_messages são criadas
    ...                normalmente pela edge function chat (service_role, já
    ...                valida membership desde o fix de 04/09) — mas a RLS das
    ...                tabelas em si nunca tinha sido exercitada direto via REST.
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    ${workspace_a_id}=    Set Variable    ${resp.json()[0]}[id]

    ${conv}=    Create Dictionary    workspace_id=${workspace_a_id}    title=Conversa Isolamento QA
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/chat_conversations    headers=${headers_a}    json=${conv}    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/chat_conversations?title=eq.Conversa Isolamento QA&select=id    headers=${headers_a}
    ${conversation_id}=    Set Variable    ${resp.json()[0]}[id]

    ${msg}=    Create Dictionary
    ...    conversation_id=${conversation_id}    workspace_id=${workspace_a_id}
    ...    content=Mensagem Isolamento QA    is_user=${True}
    POST    ${SUPABASE_URL}/rest/v1/chat_messages    headers=${headers_a}    json=${msg}

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/chat_conversations?id=eq.${conversation_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/chat_messages?conversation_id=eq.${conversation_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/chat_conversations?id=eq.${conversation_id}    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/chat_conversations?id=eq.${conversation_id}&select=id    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

Usuario B Nao Le Edita Ou Apaga Budget De A Via REST Direto
    [Documentation]    budgets é tabela morta na UI (nenhuma tela chama) mas a
    ...                RLS existe e nunca tinha sido verificada.
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    ${workspace_a_id}=    Set Variable    ${resp.json()[0]}[id]
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/categories?name=eq.Alimentação&select=id    headers=${headers_a}
    ${category_id}=    Set Variable    ${resp.json()[0]}[id]

    ${budget}=    Create Dictionary
    ...    workspace_id=${workspace_a_id}    category_id=${category_id}    amount_limit=500
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/budgets    headers=${headers_a}    json=${budget}    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/budgets?workspace_id=eq.${workspace_a_id}&category_id=eq.${category_id}&select=id
    ...    headers=${headers_a}
    ${budget_id}=    Set Variable    ${resp.json()[0]}[id]

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/budgets?id=eq.${budget_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${patch}=    Create Dictionary    amount_limit=999999
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/budgets?id=eq.${budget_id}    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/budgets?id=eq.${budget_id}&select=amount_limit    headers=${headers_a}
    Should Be Equal As Numbers    ${resp.json()[0]}[amount_limit]    500

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/budgets?id=eq.${budget_id}    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/budgets?id=eq.${budget_id}&select=id    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

Usuario B Nao Consegue Ler Ou Apagar Vinculo transaction_tags De A
    [Documentation]    transaction_tags usa uma policy via JOIN
    ...                (transactions + workspace_members) — nunca tinha teste
    ...                dedicado. Cria transação+tag+vínculo com A e confirma
    ...                que B não enxerga nem apaga o vínculo.
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    ${workspace_a_id}=    Set Variable    ${resp.json()[0]}[id]

    ${acc}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Misc QA    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${workspace_a_id}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers_a}    json=${acc}
    ${account_id}=    Set Variable    ${resp.json()}

    ${tag}=    Create Dictionary    name=tag-misc-qa    color=#6366f1    workspace_id=${workspace_a_id}
    POST    ${SUPABASE_URL}/rest/v1/tags    headers=${headers_a}    json=${tag}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/tags?name=eq.tag-misc-qa&select=id    headers=${headers_a}
    ${tag_id}=    Set Variable    ${resp.json()[0]}[id]

    ${tx}=    Create Dictionary
    ...    workspace_id=${workspace_a_id}    account_id=${account_id}
    ...    amount=25    type=expense    merchant_name=Transacao Misc QA
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers_a}    json=${tx}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transactions?merchant_name=eq.Transacao Misc QA&select=id    headers=${headers_a}
    ${transaction_id}=    Set Variable    ${resp.json()[0]}[id]

    ${link}=    Create Dictionary    transaction_id=${transaction_id}    tag_id=${tag_id}
    POST    ${SUPABASE_URL}/rest/v1/transaction_tags    headers=${headers_a}    json=${link}

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transaction_tags?transaction_id=eq.${transaction_id}&select=tag_id
    ...    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${resp}=    DELETE
    ...    url=${SUPABASE_URL}/rest/v1/transaction_tags?transaction_id=eq.${transaction_id}&tag_id=eq.${tag_id}
    ...    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transaction_tags?transaction_id=eq.${transaction_id}&select=tag_id
    ...    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

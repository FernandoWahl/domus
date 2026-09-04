*** Settings ***
Documentation    Testes da edge function `chat` (assistente Cato): fluxo normal
...              (membro do próprio workspace) e regressão da vulnerabilidade
...              mais grave encontrada nesta sessão de testes — vazamento de
...              dados financeiros pra qualquer usuário autenticado, de
...              qualquer workspace (já corrigida, ver documentação do 2º
...              teste). Requer supabase functions serve rodando E
...              OPENROUTER_API_KEY configurada em supabase/functions/.env
...              (custa chamada real de LLM — poucos testes, propositalmente).
Resource         ../resources/common.resource
Suite Setup       Setup Chat Test Users
Suite Teardown    Teardown Two Isolated Users


*** Variables ***
${USER_A_ID}         ${NONE}
${USER_B_ID}          ${NONE}
${USER_A_TOKEN}       ${NONE}
${USER_B_TOKEN}       ${NONE}
${WORKSPACE_A_ID}     ${NONE}
${ACCOUNT_A_ID}       ${NONE}


*** Test Cases ***
Membro Do Workspace Conversa Com Cato E Recebe Resposta Real
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    message=Oi Cato, tudo bem?    workspaceId=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/chat    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    Should Not Be Empty    ${resp.json()}[response]
    Should Not Be Empty    ${resp.json()}[conversationId]

[REGRESSÃO CORRIGIDA] Chat Nao Vaza Mais Dados De Workspace Alheio
    [Documentation]    ACHADO MAIS GRAVE DESTA SESSÃO DE AUDITORIA (CORRIGIDO):
    ...                a edge function `chat` usava SERVICE_ROLE_KEY internamente
    ...                (pra RAG: contas, cartões, orçamentos, transações,
    ...                memórias) e não tinha NENHUMA checagem de que o chamador
    ...                era membro do workspaceId enviado no corpo da requisição
    ...                — diferente de manage-members/index.ts, que já fazia essa
    ...                checagem corretamente. Confirmado ao vivo: usuário B,
    ...                totalmente sem relação com o workspace de A, mandava o
    ...                UUID do workspace de A e o Cato respondia com dados reais
    ...                (nome de contas etc) — vazamento de dados financeiros
    ...                completo. CORRIGIDO: chat/index.ts agora extrai o JWT do
    ...                header Authorization, chama auth.getUser(), e checa
    ...                membership em workspace_members (query direta — não via
    ...                RPC is_member_of, que dependeria de auth.uid() vazio numa
    ...                sessão service_role) antes de tocar em qualquer dado. Este
    ...                teste agora é regressão: deve continuar retornando 403
    ...                pra sempre; se voltar a vazar dado (200 + conteúdo), é
    ...                reintrodução do bug.
    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${body}=    Create Dictionary
    ...    message=Qual o nome das minhas contas bancárias?    workspaceId=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/chat    headers=${headers_b}    json=${body}    expected_status=any
    Status Should Be    403    ${resp}
    Should Be Equal As Strings    ${resp.json()}[error]    Acesso negado

[REGRESSÃO CORRIGIDA] Learn-Memory Nao Grava Mais Em Workspace Alheio
    [Documentation]    Mesma classe de vulnerabilidade do teste acima, na
    ...                function learn-memory (grava "memórias" na tabela
    ...                memories sem checar membership) — corrigida com o mesmo
    ...                padrão. Confirma que usuário B não consegue mais injetar
    ...                memória no workspace de A.
    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${body}=    Create Dictionary
    ...    message=Quero comprar um carro em dezembro    workspaceId=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/functions/v1/learn-memory    headers=${headers_b}    json=${body}    expected_status=any
    Status Should Be    403    ${resp}
    Should Be Equal As Strings    ${resp.json()}[error]    Acesso negado


*** Keywords ***
Setup Chat Test Users
    Setup Two Isolated Users
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    Set Suite Variable    ${WORKSPACE_A_ID}    ${resp.json()[0]}[id]

    ${body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Vazamento QA    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers_a}    json=${body}
    Set Suite Variable    ${ACCOUNT_A_ID}    ${resp.json()}

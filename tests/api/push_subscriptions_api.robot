*** Settings ***
Documentation    Segurança: isolamento de public.push_subscriptions (Web Push).
...              Diferente das demais tabelas de notificação (workspace-scoped),
...              esta é user-scoped (`using (user_id = auth.uid())`) — cada
...              subscription pertence a um device de um usuário específico,
...              não ao workspace. Confirma que B não lê/edita/apaga a
...              subscription de A, e que A não consegue se inscrever
...              forjando o user_id de outro usuário (bypass do WITH CHECK).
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
Usuario B Nao Le Edita Ou Apaga Push Subscription De A Via REST Direto
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${sub}=    Create Dictionary
    ...    user_id=${USER_A_ID}    endpoint=https://fcm.googleapis.com/fcm/send/isolamento-qa-a
    ...    p256dh=chave-p256dh-fake-a    auth=chave-auth-fake-a
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/push_subscriptions    headers=${headers_a}    json=${sub}    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.https://fcm.googleapis.com/fcm/send/isolamento-qa-a&select=id
    ...    headers=${headers_a}
    ${subscription_id}=    Set Variable    ${resp.json()[0]}[id]

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/push_subscriptions?id=eq.${subscription_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${patch}=    Create Dictionary    p256dh=hackeada-pela-b
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/push_subscriptions?id=eq.${subscription_id}    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/push_subscriptions?id=eq.${subscription_id}&select=p256dh    headers=${headers_a}
    Should Be Equal As Strings    ${resp.json()[0]}[p256dh]    chave-p256dh-fake-a

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/push_subscriptions?id=eq.${subscription_id}    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/push_subscriptions?id=eq.${subscription_id}&select=id    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

Usuario A Nao Consegue Criar Push Subscription Forjando User Id De B
    [Documentation]    WITH CHECK (user_id = auth.uid()) precisa bloquear
    ...                insert com user_id de outra pessoa — sem isso, A
    ...                conseguiria fazer B "assinar" um device que A controla
    ...                e roubar as notificações endereçadas a B.
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${sub}=    Create Dictionary
    ...    user_id=${USER_B_ID}    endpoint=https://fcm.googleapis.com/fcm/send/isolamento-qa-forjado
    ...    p256dh=chave-p256dh-fake-forjada    auth=chave-auth-fake-forjada
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/push_subscriptions    headers=${headers_a}    json=${sub}    expected_status=any
    Status Should Not Be    201    ${resp}

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.https://fcm.googleapis.com/fcm/send/isolamento-qa-forjado&select=id
    ...    headers=${headers_b}
    Length Should Be    ${resp.json()}    0

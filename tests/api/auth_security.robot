*** Settings ***
Documentation    Segurança: autenticação e autorização — acesso sem token,
...              token inválido, enumeração de e-mail, política de senha.
Resource         ../resources/common.resource


*** Test Cases ***
Sem Apikey Retorna Vazio, Nao Erro — Protecao E Via RLS Nao Via Apikey
    [Documentation]    No Supabase, apikey é roteamento/identificação de
    ...                projeto, não é a camada de segurança — o Kong local
    ...                deixa passar sem apikey e o PostgREST responde 200.
    ...                A proteção real é o RLS: sem auth.uid(), toda policy
    ...                baseada em workspace_members retorna vazio. Testado
    ...                explicitamente pra não confundir "sem erro HTTP" com
    ...                "inseguro" — o dado real nunca vaza.
    ${resp}=    GET    ${SUPABASE_URL}/rest/v1/workspaces
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

Apikey Sem Sessao De Usuario Nao Enxerga Nenhum Workspace
    [Documentation]    Mesma garantia acima, mas com o anon key presente
    ...                (uso normal do frontend antes de logar) — RLS não
    ...                libera nada sem auth.uid().
    ${headers}=    Anon Headers
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

Token JWT Adulterado E Rejeitado
    ${headers}=    Create Supabase Session    token.jwt.invalido-adulterado
    ${resp}=    GET    ${SUPABASE_URL}/rest/v1/workspaces    headers=${headers}    expected_status=any
    Status Should Not Be    200    ${resp}

Recuperacao De Senha Nao Revela Se Email Existe
    [Documentation]    /auth/v1/recover deve responder igual (200) pra e-mail
    ...                existente e pra e-mail que nunca existiu — evita
    ...                enumeração de contas.
    ${email_real}=    Random Test Email
    Create Confirmed User    ${email_real}    senha123456
    ${headers}=    Anon Headers

    ${body_real}=    Create Dictionary    email=${email_real}
    ${resp_real}=    POST    ${SUPABASE_URL}/auth/v1/recover    headers=${headers}    json=${body_real}

    ${body_fake}=    Create Dictionary    email=nao-existe-jamais-${email_real}
    ${resp_fake}=    POST    ${SUPABASE_URL}/auth/v1/recover    headers=${headers}    json=${body_fake}

    Status Should Be    200    ${resp_real}
    Should Be Equal As Integers    ${resp_real.status_code}    ${resp_fake.status_code}

Senha Curta E Rejeitada No Signup
    [Documentation]    minimum_password_length=6 no config.toml — o backend
    ...                deve recusar senha menor que isso mesmo se o client
    ...                não validar (Signup.vue hoje não valida tamanho mínimo).
    ${email}=    Random Test Email
    ${headers}=    Anon Headers
    ${body}=    Create Dictionary    email=${email}    password=123
    ${resp}=    POST    ${SUPABASE_URL}/auth/v1/signup    headers=${headers}    json=${body}    expected_status=any
    Status Should Not Be    200    ${resp}

Signup Nao Retorna Sessao Automatica
    [Documentation]    Regressão do bug corrigido nesta reconstrução
    ...                (enable_confirmations estava false): signup não deve
    ...                mais devolver access_token direto, só depois de
    ...                confirmar o e-mail.
    ${email}=    Random Test Email
    ${headers}=    Anon Headers
    ${body}=    Create Dictionary    email=${email}    password=senha123456
    ${resp}=    POST    ${SUPABASE_URL}/auth/v1/signup    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    Dictionary Should Not Contain Key    ${resp.json()}    access_token

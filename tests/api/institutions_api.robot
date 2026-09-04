*** Settings ***
Documentation    Testes de API/segurança de instituições (catálogo global,
...              compartilhado por TODOS os workspaces — sem workspace_id).
Resource         ../resources/common.resource
Suite Setup       Setup Test User
Suite Teardown    Teardown Test User


*** Variables ***
${TEST_USER_ID}    ${NONE}
${TOKEN}            ${NONE}


*** Test Cases ***
Usuario Comum Nao Consegue Mais Vandalizar Catalogo Global (Regressao Do Fix)
    [Documentation]    ACHADO NESTE AUDIT, CORRIGIDO (migration 20260904160000):
    ...                as 4 policies de institutions só checavam
    ...                auth.role() = 'authenticated' — sem nenhuma checagem de
    ...                dono. Qualquer usuário comum editava/apagava QUALQUER
    ...                instituição do catálogo compartilhado (ex: renomear
    ...                "Itaú" pra todo mundo). Fix: coluna created_by — quem
    ...                cria uma instituição custom só edita/apaga a própria;
    ...                instituições do seed (created_by NULL, como Itaú) ficam
    ...                congeladas pra qualquer usuário via client. Este teste
    ...                confirma que o PATCH agora é ignorado pela RLS (0 linhas
    ...                afetadas, nome permanece o original).
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/institutions?slug=eq.itau&select=id,name    headers=${headers}
    ${institution_id}=    Set Variable    ${resp.json()[0]}[id]
    ${original_name}=    Set Variable    ${resp.json()[0]}[name]

    ${body}=    Create Dictionary    name=VANDALIZADO
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/institutions?id=eq.${institution_id}    headers=${headers}    json=${body}
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/institutions?id=eq.${institution_id}&select=name    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[name]    ${original_name}

Usuario Consegue Editar E Apagar Institution Que Ele Mesmo Criou
    [Documentation]    Confirma que o fix de created_by não quebrou o fluxo
    ...                legítimo: quem cria uma instituição própria continua
    ...                conseguindo editar e apagar ela mesma.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${body}=    Create Dictionary
    ...    slug=propria-qa-${TEST_USER_ID}    name=Banco Proprio QA
    ...    logo_base64=data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=    created_by=${TEST_USER_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/institutions    headers=${headers}    json=${body}    expected_status=any
    Status Should Be    201    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/institutions?slug=eq.propria-qa-${TEST_USER_ID}&select=id    headers=${headers}
    ${institution_id}=    Set Variable    ${resp.json()[0]}[id]

    ${edit}=    Create Dictionary    name=Banco Proprio QA Editado
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/institutions?id=eq.${institution_id}    headers=${headers}    json=${edit}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/institutions?id=eq.${institution_id}&select=name    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[name]    Banco Proprio QA Editado

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/institutions?id=eq.${institution_id}    headers=${headers}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/institutions?id=eq.${institution_id}&select=id    headers=${headers}
    Length Should Be    ${resp.json()}    0

[XSS CORRIGIDO NO CLIENT] Backend Ainda Nao Sanitiza SVG — Defesa Agora E No v-html
    [Documentation]    ACHADO NESTE AUDIT: Institutions.vue linha ~121 renderiza
    ...                o SVG colado pelo usuário via `v-html="modal.form.svg"`
    ...                no preview do formulário, sem sanitização — SVG aceita
    ...                <script> e atributos de evento (onload etc). CORRIGIDO
    ...                (04/09): o preview agora passa por
    ...                `DOMPurify.sanitize(...)` antes do v-html (só sanitiza no
    ...                client, na hora de renderizar — não há trigger no banco
    ...                limpando o SVG armazenado). Corrigido também: só o dono
    ...                (created_by) edita a própria instituição — reduz bastante
    ...                o alcance (antes, um atacante podia plantar o payload em
    ...                QUALQUER instituição do catálogo compartilhado; agora só
    ...                nas que ele mesmo criar). O backend continua aceitando e
    ...                gravando o SVG cru como está (não é vulnerabilidade em si
    ...                — a defesa é no render, não no storage). Este teste
    ...                confirma que o storage continua sem sanitização (esperado)
    ...                e serve de lembrete: se algum dia outro componente
    ...                renderizar institutions.logo_base64/svg via v-html sem
    ...                passar por DOMPurify, o XSS volta.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${payload}=    Set Variable    data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIj48L3N2Zz4=
    ${body}=    Create Dictionary    slug=xss-qa-${TEST_USER_ID}    name=Banco XSS QA    logo_base64=${payload}    created_by=${TEST_USER_ID}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/institutions    headers=${headers}    json=${body}    expected_status=any
    Status Should Be    201    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/institutions?slug=eq.xss-qa-${TEST_USER_ID}&select=logo_base64    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[logo_base64]    ${payload}

    [Teardown]    Cleanup XSS Institution


*** Keywords ***
Setup Test User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Instituicoes API QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    Set Suite Variable    ${TOKEN}    ${session}[access_token]

Cleanup XSS Institution
    ${headers}=    Create Supabase Session    ${TOKEN}
    DELETE    url=${SUPABASE_URL}/rest/v1/institutions?slug=eq.xss-qa-${TEST_USER_ID}    headers=${headers}

Teardown Test User
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

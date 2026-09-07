*** Settings ***
Documentation    Testes de API da preferência de exibição de saldo
...              (coluna profiles.show_balances, migration
...              20260905040000_add_show_balances_to_profiles.sql).
Resource         ../resources/common.resource
Suite Setup       Setup Two Isolated Users
Suite Teardown    Teardown Two Isolated Users


*** Test Cases ***
Show Balances Vem True Por Padrao
    [Documentation]    Coluna nova tem default true — usuário recém-criado
    ...                deve nascer com saldos visíveis.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/profiles?id=eq.${USER_A_ID}&select=show_balances
    ...    headers=${headers}
    Status Should Be    200    ${resp}
    Should Be Equal    ${resp.json()[0]}[show_balances]    ${True}

Usuario Alterna Sua Propria Preferencia E Persiste
    [Documentation]    PATCH do próprio usuário em profiles.show_balances deve
    ...                gravar e ser lido de volta corretamente.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}

    ${patch}=    Create Dictionary    show_balances=${False}
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/profiles?id=eq.${USER_A_ID}
    ...    headers=${headers}    json=${patch}
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/profiles?id=eq.${USER_A_ID}&select=show_balances
    ...    headers=${headers}
    Should Be Equal    ${resp.json()[0]}[show_balances]    ${False}

    # Reverte pra não vazar estado entre testes
    ${patch}=    Create Dictionary    show_balances=${True}
    PATCH    url=${SUPABASE_URL}/rest/v1/profiles?id=eq.${USER_A_ID}    headers=${headers}    json=${patch}

Usuario B Nao Consegue Alterar Preferencia Do Usuario A
    [Documentation]    RLS de profiles só permite update com id = auth.uid() —
    ...                B tentando fazer PATCH filtrando pelo id de A deve
    ...                afetar 0 linhas (filtro de RLS restringe o UPDATE ao
    ...                próprio registro do usuário autenticado).
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}

    ${patch}=    Create Dictionary    show_balances=${False}
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/profiles?id=eq.${USER_A_ID}
    ...    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/profiles?id=eq.${USER_A_ID}&select=show_balances
    ...    headers=${headers_a}
    Should Be Equal    ${resp.json()[0]}[show_balances]    ${True}

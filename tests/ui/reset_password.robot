*** Settings ***
Documentation    Testes de UI do fluxo de recuperação de senha (/reset-password
...              → email via Mailpit → /update-password → login com senha nova).
...              Investiga um achado: UpdatePassword.vue lê
...              window.location.search pra pegar access_token/refresh_token,
...              mas o GoTrue manda esses tokens no HASH da URL (#access_token=...),
...              não em query params — código morto em teoria, mas o
...              supabase-js já processa o hash sozinho por padrão
...              (detectSessionInUrl). Este teste confirma empiricamente se o
...              fluxo funciona apesar disso.
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}
${TEST_EMAIL}       ${NONE}


*** Test Cases ***
Tela De Recuperar Senha Envia Email E Confirma Sucesso
    Go To    ${BASE_URL}/reset-password
    Fill Text    id=email    ${TEST_EMAIL}
    Click    button[type="submit"]
    Wait For Elements State    text=Link de recuperação enviado!    visible

Fluxo Completo — Link Do Email Ate Login Com Senha Nova
    [Documentation]    Ponta a ponta real: pega o link do Mailpit, segue até
    ...                /update-password, define senha nova, confirma que o
    ...                login com a senha ANTIGA para de funcionar e a NOVA passa
    ...                a funcionar.
    ${message}=    Wait For Mailpit Message    ${TEST_EMAIL}    timeout=10
    ${link}=    Get Confirmation Link    ${message}[ID]

    Go To    ${link}
    Wait For Elements State    h1:text("Nova Senha")    visible    timeout=15s

    Fill Text    id=password    senhaNova123456
    Fill Text    id=confirmPassword    senhaNova123456
    Click    button[type="submit"]

    # ACHADO: o código faz router.push('/signin?success=password-updated')
    # pra mostrar "Senha atualizada com sucesso!" — mas nesse momento a sessão
    # de recovery já virou uma sessão válida, e o guard global de rota
    # redireciona usuário autenticado que tenta acessar /signin direto pra
    # /dashboard. A mensagem de sucesso em Signin.vue nunca é vista (código
    # morto), mas não é um bug funcional: o usuário acaba logado com a senha
    # nova, que é o resultado que importa.
    Wait Until Path Is    /dashboard

    ${session_old}=    Sign In Expect Failure    ${TEST_EMAIL}    senha123456
    Should Be Equal    ${session_old}    ${NONE}

    ${session_new}=    Sign In    ${TEST_EMAIL}    senhaNova123456
    Should Not Be Empty    ${session_new}[access_token]


*** Keywords ***
Setup Logged In User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Reset QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    Set Suite Variable    ${TEST_EMAIL}    ${email}
    Open Domus Browser

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

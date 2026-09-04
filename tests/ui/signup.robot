*** Settings ***
Documentation    Testes de UI da tela de cadastro (/signup), incluindo o fluxo
...              completo de confirmação de e-mail via Mailpit.
Resource         ../resources/common.resource
Suite Setup       Open Domus Browser
Suite Teardown    Close Domus Browser


*** Test Cases ***
Tela De Cadastro Carrega Com Formulario Completo
    Go To    ${BASE_URL}/signup
    Get Text    h1    ==    Criar Conta
    Wait For Elements State    id=firstName    visible
    Wait For Elements State    id=lastName    visible
    Wait For Elements State    id=familyName    visible
    Wait For Elements State    id=email    visible
    Wait For Elements State    id=password    visible

Cadastro Nao Autentica Direto — Exige Confirmacao De Email
    [Documentation]    Regressão do bug corrigido nesta reconstrução: signup
    ...                não deve logar o usuário automaticamente (enable_confirmations=true).
    ${email}=    Random Test Email
    Go To    ${BASE_URL}/signup
    Fill Text    id=firstName    Teste
    Fill Text    id=lastName    QA
    Fill Text    id=familyName    Familia QA
    Fill Text    id=email    ${email}
    Fill Text    id=password    senha123456
    Check Checkbox    id=agreeToTerms
    Click    button[type="submit"]

    Wait Until Path Is    /signin
    Get Text    text=Verifique seu email    contains    Verifique seu email

Cadastro Completo Ate Confirmacao De Email Via Mailpit
    [Documentation]    Fluxo ponta a ponta real: cadastra, pega o link de
    ...                confirmação no Mailpit, segue o link e confirma que o
    ...                usuário fica com email_confirmed (via login funcionando).
    ${email}=    Random Test Email
    Go To    ${BASE_URL}/signup
    Fill Text    id=firstName    Teste
    Fill Text    id=lastName    Confirmacao
    Fill Text    id=familyName    Familia Confirmacao
    Fill Text    id=email    ${email}
    Fill Text    id=password    senha123456
    Check Checkbox    id=agreeToTerms
    Click    button[type="submit"]

    ${message}=    Wait For Mailpit Message    ${email}    timeout=10
    ${link}=    Get Confirmation Link    ${message}[ID]

    ${status}    ${location}=    Follow Verification Link    ${link}
    Should Be Equal As Integers    ${status}    303
    Should Contain    ${location}    access_token=

    # Login já deve funcionar agora (conta confirmada)
    ${session}=    Sign In    ${email}    senha123456
    Should Not Be Empty    ${session}[access_token]

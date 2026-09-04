*** Settings ***
Documentation    Testes de UI da tela de login (/signin).
Resource         ../resources/common.resource
Suite Setup       Open Domus Browser
Suite Teardown    Close Domus Browser
Test Teardown     Delete Test User If Exists


*** Variables ***
${TEST_USER_ID}    ${NONE}


*** Test Cases ***
Tela De Login Carrega Com Formulario Completo
    Go To    ${BASE_URL}/signin
    Get Text    h1    ==    Entrar
    Wait For Elements State    id=email    visible
    Wait For Elements State    id=password    visible
    Get Text    button[type="submit"]    ==    Entrar

Login Com Credenciais Invalidas Mostra Erro
    Go To    ${BASE_URL}/signin
    Fill Text    id=email    naoexiste@domus.local
    Fill Text    id=password    senhaerrada123
    Click    button[type="submit"]
    Get Text    text=Credenciais inválidas    contains    Credenciais inválidas

Login Com Credenciais Validas Autentica E Redireciona
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Teste QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]

    Go To    ${BASE_URL}/signin
    Fill Text    id=email    ${email}
    Fill Text    id=password    senha123456
    Click    button[type="submit"]

    # Sai da tela de login assim que autentica — não deve mais estar em /signin
    Wait Until Path Is Not    /signin


*** Keywords ***
Delete Test User If Exists
    IF    $TEST_USER_ID is not None
        Delete User    ${TEST_USER_ID}
        Set Suite Variable    ${TEST_USER_ID}    ${NONE}
    END

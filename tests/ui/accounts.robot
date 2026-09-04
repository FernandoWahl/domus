*** Settings ***
Documentation    Testes de UI da tela de Contas (/accounts): criar, editar,
...              marcar como padrão e excluir conta.
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}


*** Test Cases ***
Tela De Contas Carrega Vazia Para Workspace Novo
    Go To    ${BASE_URL}/accounts
    Get Text    text=Nenhuma conta encontrada    contains    Nenhuma conta encontrada

Criar Conta Preenche Formulario E Aparece Na Listagem
    Go To    ${BASE_URL}/accounts/new
    Wait For Elements State    form select    visible
    Select Options By    form select    value    checking
    Fill Text    form input[type="text"]:not([placeholder])    Conta Corrente QA
    Fill Text    input[placeholder="0,00"] >> nth=0    1500,00
    Fill Text    input[placeholder="0,00"] >> nth=1    300,00
    Click    button[type="submit"]

    Wait Until Path Is    /accounts
    Wait For Elements State    text=Conta Corrente QA    visible
    Get Text    text=R$ 1.500,00 >> nth=0    contains    1.500,00

Editar Conta Marca Como Padrao
    [Documentation]    Regressão do trigger enforce_single_default_account:
    ...                marcar uma conta como padrão não deve quebrar mesmo
    ...                sendo a única conta do workspace.
    Go To    ${BASE_URL}/accounts
    Click    text=Conta Corrente QA >> xpath=ancestor::div[contains(@class,"cursor-pointer")][1] >> button[title="Mais ações"]
    Click    text=Editar
    Wait For Elements State    id=is_default    attached
    Click    label[for="is_default"]
    Click    button[type="submit"]

    Wait Until Path Is    /accounts
    Wait For Elements State    text=Principal    visible

Excluir Conta Remove Da Listagem
    Go To    ${BASE_URL}/accounts
    Click    text=Conta Corrente QA >> xpath=ancestor::div[contains(@class,"cursor-pointer")][1] >> button[title="Mais ações"]
    Click    text=Excluir
    Wait For Elements State    button.bg-red-600    visible
    Click    button.bg-red-600

    Wait For Elements State    text=Nenhuma conta encontrada    visible


*** Keywords ***
Setup Logged In User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Contas QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

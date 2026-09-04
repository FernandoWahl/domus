*** Settings ***
Documentation    Testes de UI de Meus Espaços (/settings/my-spaces): criar,
...              trocar workspace ativo, excluir.
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}


*** Test Cases ***
Tela Mostra Um Workspace Proprio Para Usuario Recem Criado
    Go To    ${BASE_URL}/settings/my-spaces
    Get Text    text=/3 espaços próprios    contains    1/3

Criar Segundo Workspace Aparece Na Listagem
    Go To    ${BASE_URL}/settings/my-spaces
    Click    text=Novo Workspace
    Wait For Elements State    [role="dialog"], .modal >> text=Novo Workspace    visible
    Fill Text    input[placeholder^="Ex: Casa"]    Trabalho QA
    Click    button[type="submit"]

    Wait For Elements State    text=Workspace criado com sucesso!    visible
    Wait For Elements State    text=Trabalho QA    visible
    Get Text    text=/3 espaços próprios    contains    2/3

Trocar Para Novo Workspace Fica Atual
    Go To    ${BASE_URL}/settings/my-spaces
    Click
    ...    text=Trabalho QA >> xpath=ancestor::div[contains(@class,"rounded-xl")][1] >> button:has-text("Selecionar")
    Wait For Elements State    text=selecionado!    visible

    Go To    ${BASE_URL}/settings/my-spaces
    Wait For Elements State
    ...    text=Trabalho QA >> xpath=ancestor::div[contains(@class,"rounded-xl")][1]//span[contains(@class,"bg-green-100")]
    ...    visible

Excluir Workspace Nao Atual Remove Da Listagem
    [Documentation]    Depois do teste anterior o workspace atual é "Trabalho QA",
    ...                então o original ("Minha Casa"/"Casa de ...") pode ser
    ...                excluído — não é mais o atual.
    Go To    ${BASE_URL}/settings/my-spaces
    Click    button[title="Excluir espaço"]:not([disabled])
    Wait For Elements State    button.bg-red-600    visible
    Click    button.bg-red-600

    Wait For Elements State    text=Workspace excluído com sucesso!    visible
    Get Text    text=/3 espaços próprios    contains    1/3


*** Keywords ***
Setup Logged In User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=MySpaces QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

*** Settings ***
Documentation    Testes de UI da tela de Instituições (/settings/institutions):
...              catálogo global (50 instituições reais seedadas), criar,
...              editar, excluir — usando uma instituição própria de teste,
...              sem mexer nos dados reais seedados. Não existe busca/filtro
...              nesta tela (achado — o plano original assumia que existiria).
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}


*** Test Cases ***
Lista As Instituicoes Seedadas
    Go To    ${BASE_URL}/settings/institutions
    Wait For Elements State    h4:text("Itaú")    visible
    Wait For Elements State    h4:text("Bradesco")    visible

Criar Instituicao Aparece Na Listagem
    Go To    ${BASE_URL}/settings/institutions
    Click    text=Nova Instituição
    Wait For Elements State    .modal >> text=Nova Instituição    visible
    Fill Text    .modal input[type="text"]    Banco QA
    Fill Text    .modal textarea    <svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>
    Click    .modal button[type="submit"]

    Wait For Elements State    text=Banco QA    visible

Editar Instituicao De Teste Muda Nome
    Go To    ${BASE_URL}/settings/institutions
    Wait For Elements State    text=Banco QA    visible
    Click    text=Banco QA >> xpath=ancestor::div[contains(@class,"rounded-xl")][1] >> button[title="Editar instituição"]
    Wait For Elements State    .modal >> text=Editar Instituição    visible
    Fill Text    .modal input[type="text"]    Banco QA Editado
    Click    .modal button[type="submit"]

    Wait For Elements State    text=Banco QA Editado    visible

Excluir Instituicao De Teste Remove Da Listagem
    Go To    ${BASE_URL}/settings/institutions
    Wait For Elements State    text=Banco QA Editado    visible
    Click    text=Banco QA Editado >> xpath=ancestor::div[contains(@class,"rounded-xl")][1] >> button[title="Excluir instituição"]
    Wait For Elements State    button.bg-red-600    visible
    Click    button.bg-red-600

    Wait For Elements State    text=Banco QA Editado    detached


*** Keywords ***
Setup Logged In User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Instituicoes QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

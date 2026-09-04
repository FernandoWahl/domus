*** Settings ***
Documentation    Testes de UI da tela de Tags (/tags): criar, editar, excluir,
...              e bloqueio de exclusão de tag em uso.
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}


*** Test Cases ***
Tela De Tags Carrega Vazia Para Workspace Novo
    Go To    ${BASE_URL}/tags
    Get Text    text=Nenhuma tag criada    contains    Nenhuma tag criada

Criar Tag Aparece Na Listagem
    Go To    ${BASE_URL}/tags/new
    Wait For Elements State    text=Nova Tag    visible
    Fill Text    input[placeholder^="reembolso"]    viagem2026
    Click    button[type="submit"]

    Wait Until Path Is    /tags
    Wait For Elements State    text=#viagem2026    visible

Editar Tag Muda Nome
    Go To    ${BASE_URL}/tags
    Click    text=#viagem2026 >> xpath=ancestor::div[contains(@class,"p-4")][1] >> button[title="Mais ações"]
    Click    text=Editar
    Wait For Elements State    input[placeholder^="reembolso"]    visible
    Fill Text    input[placeholder^="reembolso"]    viagem2026-renomeada
    Click    button[type="submit"]

    Wait Until Path Is    /tags
    Wait For Elements State    text=#viagem2026-renomeada    visible

Excluir Tag Sem Uso Remove Da Listagem
    Go To    ${BASE_URL}/tags
    Click
    ...    text=#viagem2026-renomeada >> xpath=ancestor::div[contains(@class,"p-4")][1] >> button[title="Mais ações"]
    Click    text=Excluir
    Wait For Elements State    button.bg-red-600    visible
    Click    button.bg-red-600

    Wait For Elements State    text=Nenhuma tag criada    visible


*** Keywords ***
Setup Logged In User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Tags QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

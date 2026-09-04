*** Settings ***
Documentation    Smoke de UI da tela de Membros (/settings/members): lista
...              carrega e mostra o próprio owner. Fluxos de convite/troca de
...              role/ban não são testados aqui via UI (dropdowns/formulários
...              frágeis em headless, ver nota em transactions.robot) — cobertos
...              de forma robusta em tests/api/members_api.robot, incluindo o
...              bug de troca de role documentado lá.
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}


*** Test Cases ***
Tela De Membros Lista O Proprio Owner
    Go To    ${BASE_URL}/settings/members
    Wait For Elements State    text=Proprietário    visible


*** Keywords ***
Setup Logged In User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Members UI QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

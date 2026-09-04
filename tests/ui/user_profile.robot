*** Settings ***
Documentation    Testes de UI da tela de Perfil (/settings/user-profile).
...              ACHADO: esta tela estava classificada como "stub" no plano
...              (Management/Settings/UserProfile.vue em si não faz nenhuma
...              chamada Supabase), mas o componente filho ProfileCard.vue tem
...              lógica real: editar nome (profiles.full_name) e trocar senha
...              (reautentica + auth.updateUser). Corrigido no PLANO_DE_TESTES.md.
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}
${TEST_EMAIL}       ${NONE}


*** Test Cases ***
Editar Nome Completo Reflete Na Tela
    Go To    ${BASE_URL}/settings/user-profile
    Wait For Elements State    text=Editar    visible
    Click    text=Editar
    Wait For Elements State    text=Editar Informações Pessoais    visible
    Fill Text    .fixed input[type="text"]    Nome Editado QA
    Click    button[type="submit"]

    Wait For Elements State    h4:text("Nome Editado QA")    visible

Trocar Senha Com Senha Atual Errada Mostra Erro E Nao Muda Nada
    Go To    ${BASE_URL}/settings/user-profile
    Click    text=Alterar Senha
    Wait For Elements State    text=Digite sua senha atual    visible
    Fill Text    input[placeholder="Digite sua senha atual"]    senhaErrada999
    Fill Text    input[placeholder="Digite sua nova senha"]    novaSenhaQA123
    Fill Text    input[placeholder="Confirme sua nova senha"]    novaSenhaQA123
    Click    button[type="submit"]

    Wait For Elements State    text=Senha atual incorreta    visible

Trocar Senha Com Senha Atual Correta Funciona
    Go To    ${BASE_URL}/settings/user-profile
    Click    text=Alterar Senha
    Wait For Elements State    text=Digite sua senha atual    visible
    Fill Text    input[placeholder="Digite sua senha atual"]    senha123456
    Fill Text    input[placeholder="Digite sua nova senha"]    novaSenhaQA123
    Fill Text    input[placeholder="Confirme sua nova senha"]    novaSenhaQA123
    Click    button[type="submit"]

    Wait For Elements State    text=Senha alterada com sucesso!    visible

    ${session_old}=    Sign In Expect Failure    ${TEST_EMAIL}    senha123456
    Should Be Equal    ${session_old}    ${NONE}

    ${session_new}=    Sign In    ${TEST_EMAIL}    novaSenhaQA123
    Should Not Be Empty    ${session_new}[access_token]


*** Keywords ***
Setup Logged In User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Perfil QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    Set Suite Variable    ${TEST_EMAIL}    ${email}
    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

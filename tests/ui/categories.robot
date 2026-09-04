*** Settings ***
Documentation    Testes de UI da tela de Categorias (/categories): regressão
...              do bug corrigido nesta sessão (categorias globais não
...              apareciam por causa de .eq('workspace_id', X) não bater com
...              workspace_id IS NULL) + criação de subcategoria.
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}
${TOKEN}            ${NONE}


*** Test Cases ***
Categorias Globais Aparecem Para Workspace Recem Criado
    [Documentation]    REGRESSÃO: sem essa correção, um workspace novo (sem
    ...                categorias próprias) via lista completamente vazia,
    ...                mesmo com as 38 categorias globais existindo no banco.
    Go To    ${BASE_URL}/categories
    Wait For Elements State    text=Alimentação    visible
    Wait For Elements State    text=Transporte    visible

    Click    button:has-text("Receitas")
    Wait For Elements State    text=Salário    visible

Criar Subcategoria Sob Categoria Global
    Go To    ${BASE_URL}/categories
    Wait For Elements State    text=Alimentação    visible
    Click
    ...    text=Alimentação >> xpath=ancestor::div[contains(@class,"justify-between")][1] >> button[title="Adicionar subcategoria"]
    Wait For Elements State    text=Nova Categoria    visible
    Fill Text    input[placeholder^="Ex: Alimentação"]    Subcategoria QA
    Click    button[type="submit"]
    Wait For Elements State    text=Categoria criada com sucesso!    visible
    Wait Until Path Is    /categories

    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/categories?name=eq.Subcategoria QA&select=parent_id,workspace_id,type
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    1
    Should Not Be Equal    ${resp.json()[0]}[parent_id]    ${NONE}
    Should Not Be Equal    ${resp.json()[0]}[workspace_id]    ${NONE}
    Should Be Equal As Strings    ${resp.json()[0]}[type]    expense


*** Keywords ***
Setup Logged In User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Categorias QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    Set Suite Variable    ${TOKEN}    ${session}[access_token]
    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

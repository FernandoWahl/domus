*** Settings ***
Documentation    Testes de UI da tela de Cartões (/credit-cards): criar cartão
...              (estático e com fechamento dinâmico), marcar como principal,
...              editar e excluir. A criação já confirma que a fatura inicial
...              nasce corretamente (create_credit_card_complete).
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}


*** Test Cases ***
Tela De Cartoes Carrega Vazia Para Workspace Novo
    Go To    ${BASE_URL}/credit-cards
    Get Text    text=Nenhum cartão encontrado    contains    Nenhum cartão encontrado

Criar Cartao Estatico Com Saldo Inicial Gera Fatura Correta
    [Documentation]    Fechamento estático (não dinâmico) — cria cartão com
    ...                saldo inicial e confirma que create_credit_card_complete
    ...                gerou a fatura já com o total_amount da despesa inicial.
    Go To    ${BASE_URL}/credit-cards/new
    Wait For Elements State    form input[type="text"]:not([placeholder])    visible
    Fill Text    form input[type="text"]:not([placeholder])    Cartao Estatico QA
    Fill Text    input[placeholder="0,00"] >> nth=0    2000,00
    Fill Text    input[placeholder="0,00"] >> nth=1    150,00
    Fill Text    input[type="number"] >> nth=0    5
    Fill Text    input[type="number"] >> nth=1    10
    Click    button[type="submit"]

    Wait Until Path Is    /credit-cards
    Wait For Elements State    text=Cartao Estatico QA    visible
    Get Text    text=R$ 150,00 >> nth=0    contains    150,00

Criar Cartao Fechamento Dinamico
    [Documentation]    Ativa "Fechamento dinâmico" — troca o campo de dia fixo
    ...                por "dias antes do vencimento" (closing_days_buffer).
    Go To    ${BASE_URL}/credit-cards/new
    Wait For Elements State    form input[type="text"]:not([placeholder])    visible
    Fill Text    form input[type="text"]:not([placeholder])    Cartao Dinamico QA
    Fill Text    input[placeholder="0,00"] >> nth=0    1000,00
    Click    label[for="dynamic_closing"]
    Fill Text    input[type="number"] >> nth=0    7
    Fill Text    input[type="number"] >> nth=1    15
    Click    button[type="submit"]

    Wait Until Path Is    /credit-cards
    Wait For Elements State    text=Cartao Dinamico QA    visible

Marcar Cartao Como Principal
    Go To    ${BASE_URL}/credit-cards
    Click    text=Cartao Estatico QA >> xpath=ancestor::div[contains(@class,"shadow-xl")][1] >> button[title="Mais ações"]
    Click    text=Editar >> nth=1
    Wait For Elements State    id=is_main    attached
    Click    label[for="is_main"]
    Click    button[type="submit"]

    Wait Until Path Is    /credit-cards
    Wait For Elements State    text=Principal    visible

Excluir Cartao Remove Da Listagem
    Go To    ${BASE_URL}/credit-cards
    Click    text=Cartao Dinamico QA >> xpath=ancestor::div[contains(@class,"shadow-xl")][1] >> button[title="Mais ações"]
    Click    text=Excluir
    Wait For Elements State    button.bg-red-600    visible
    Click    button.bg-red-600

    Wait For Elements State    text=Cartao Dinamico QA    detached


*** Keywords ***
Setup Logged In User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Cartoes QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

*** Settings ***
Documentation    Testes de UI do fluxo de criação de transação (TransactionModal,
...              acessado via FAB de /accounts) e da listagem em /transactions/*.
...              O modal de transação é compartilhado entre várias telas; aqui
...              testamos pela entrada real que o usuário usa (FAB do Accounts).
...
...              HISTÓRICO DE INSTABILIDADE (RAIZ ACHADA E CORRIGIDA): estes 2
...              testes usam dropdowns de busca customizados (@mousedown + @blur
...              com timeout) — mitigado com mousedown via JS direto. A falha
...              intermitente real, porém, era outra: após o Click no submit,
...              o teste só fazia `Wait Until Path Is /accounts`, que é trivial
...              (o FAB já abre por cima de /accounts, não navega) — então a
...              query REST disparava antes do `await supabase.insert(...)`
...              em TransactionModal.vue terminar de comitar. Corrigido
...              esperando `[role="dialog"]` ficar hidden (só acontece depois
...              do insert resolver, via closeModal() pós-await) antes de
...              consultar a REST API. Achado real preservado: o campo
...              Descrição tinha `required` fixo no HTML mesmo sendo opcional
...              pra transferências na lógica JS (corrigido em TransactionModal.vue).
...              A lógica de negócio em si (create_transfer, insert de transação)
...              também está coberta nos testes de API (tests/api/transactions_api.robot).
...
...              Cartão de crédito saiu de Receitas/Despesas/Transferências/Extrato
...              por enquanto (allowed-methods=['account'] nessas telas) — o teste
...              de compra parcelada por cartão (create_installment_transaction_card)
...              foi removido daqui até o cartão voltar a esse fluxo.
Resource         ../resources/common.resource
Suite Setup       Setup Logged In User With Accounts
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}    ${NONE}
${TOKEN}            ${NONE}
${WORKSPACE_ID}     ${NONE}
${ACCOUNT_A_ID}     ${NONE}
${ACCOUNT_B_ID}     ${NONE}


*** Test Cases ***
FAB De Nova Transacao Abre Modal (Regressao Do Fix)
    [Documentation]    O FAB "Nova Transação" em /transactions/* agora abre um
    ...                menu (Nova Receita/Despesa/Transferência), igual ao FAB
    ...                de /accounts, mas sem "Nova Conta" — cartão fica de fora
    ...                dessas telas por enquanto.
    Go To    ${BASE_URL}/transactions/expense
    Click    button[title="Nova Transação"]
    Click    text=Nova Despesa
    Wait For Elements State    [role="dialog"] >> text=Nova Transação    visible

Criar Despesa Via Modal De Transacao Aparece No Extrato
    Go To    ${BASE_URL}/accounts
    Click    button[title="Novo"]
    Click    text=Nova Despesa
    Wait For Elements State    text=Nova Transação    visible

    Fill Text    [role="dialog"] input[placeholder="0,00"] >> nth=0    88,50
    Fill Text    [role="dialog"] input[placeholder^="Ex:"]    Mercado QA
    Click    [role="dialog"] input[placeholder="Buscar categoria..."]
    Type Text    [role="dialog"] input[placeholder="Buscar categoria..."]    Alimenta
    Select Dropdown Item Via Mousedown    [role="dialog"] >> text=Alimentação
    Click    [role="dialog"] input[placeholder="Buscar conta..."]
    Type Text    [role="dialog"] input[placeholder="Buscar conta..."]    Transacoes A
    Select Dropdown Item Via Mousedown    [role="dialog"] >> text=Conta Transacoes A

    Click    button[type="submit"]
    Wait For Elements State    text=Transação criada com sucesso!    visible    timeout=10s
    Wait Until Path Is    /accounts

    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transactions?workspace_id=eq.${WORKSPACE_ID}&type=eq.expense&merchant_name=eq.Mercado QA&select=amount,category_id,account_id
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    1
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    88.5
    Should Not Be Equal    ${resp.json()[0]}[category_id]    ${NONE}
    Should Not Be Equal    ${resp.json()[0]}[account_id]    ${NONE}

    Go To    ${BASE_URL}/transactions/expense
    Wait For Elements State    text=Mercado QA    visible    timeout=20s
    Get Text    text=Alimentação    contains    Alimentação

Criar Transferencia Entre Contas Via Modal
    Go To    ${BASE_URL}/accounts
    Click    button[title="Novo"]
    Click    text=Nova Transferência
    Wait For Elements State    text=Nova Transação    visible

    Fill Text    [role="dialog"] input[placeholder="0,00"] >> nth=0    50,00
    Click    [role="dialog"] input[placeholder="Buscar conta de origem..."]
    Type Text    [role="dialog"] input[placeholder="Buscar conta de origem..."]    Transacoes A
    Select Dropdown Item Via Mousedown    [role="dialog"] >> text=Conta Transacoes A
    Click    [role="dialog"] input[placeholder="Buscar conta de destino..."]
    Type Text    [role="dialog"] input[placeholder="Buscar conta de destino..."]    Transacoes B
    Select Dropdown Item Via Mousedown    [role="dialog"] >> text=Conta Transacoes B

    Click    button[type="submit"]
    Wait For Elements State    text=Transferência realizada com sucesso!    visible    timeout=10s
    Wait Until Path Is    /accounts

    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transfers?workspace_id=eq.${WORKSPACE_ID}&select=id    headers=${headers}
    Length Should Be    ${resp.json()}    1


*** Keywords ***
Select Dropdown Item Via Mousedown
    [Documentation]    Os dropdowns de busca (categoria/conta) do TransactionModal
    ...                usam @mousedown + @blur com setTimeout(200ms) pra fechar —
    ...                um Click comum do Playwright às vezes perde a corrida contra
    ...                esse timeout (o item some do DOM antes do clique completar
    ...                as checagens de estabilidade). Disparar mousedown/mouseup
    ...                direto via JS evita a corrida.
    [Arguments]    ${selector}
    Wait For Elements State    ${selector}    visible
    Evaluate JavaScript    ${selector}    (el) => {
    ...    el.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
    ...    el.dispatchEvent(new MouseEvent('mouseup', {bubbles: true}));
    ...    }

Setup Logged In User With Accounts
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Transacoes QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    Set Suite Variable    ${TOKEN}    ${session}[access_token]

    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers}
    Set Suite Variable    ${WORKSPACE_ID}    ${resp.json()[0]}[id]

    ${body_a}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Transacoes A    p_type=checking
    ...    p_initial_balance=1000    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_ID}
    ${resp_a}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body_a}
    Set Suite Variable    ${ACCOUNT_A_ID}    ${resp_a.json()}

    ${body_b}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Transacoes B    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_ID}
    ${resp_b}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body_b}
    Set Suite Variable    ${ACCOUNT_B_ID}    ${resp_b.json()}

    Open Domus Browser
    Login Via UI    ${email}    senha123456

Teardown Logged In User
    Close Domus Browser
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

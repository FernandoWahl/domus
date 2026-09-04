*** Settings ***
Documentation    Testes de API da lógica financeira de transações: RPC
...              create_transfer (2 pernas atômicas), create_installment_transaction
...              (parcelamento — SEM wiring de UI hoje, só testável via RPC direto),
...              get_balance_before_date, e isolamento multi-tenant nas duas
...              primeiras (SECURITY INVOKER, protegidas por RLS normal).
Resource         ../resources/common.resource
Library          DateTime
Suite Setup       Setup Transactions Test Users
Suite Teardown    Teardown Two Isolated Users


*** Variables ***
${USER_A_ID}         ${NONE}
${USER_B_ID}          ${NONE}
${USER_A_TOKEN}       ${NONE}
${USER_B_TOKEN}       ${NONE}
${WORKSPACE_A_ID}     ${NONE}
${WORKSPACE_B_ID}     ${NONE}
${ACCOUNT_A1_ID}      ${NONE}
${ACCOUNT_A2_ID}      ${NONE}


*** Test Cases ***
Create Transfer Gera As Duas Pernas E O Registro De Transfer Atomicamente
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_workspace_id=${WORKSPACE_A_ID}    p_origin_account_id=${ACCOUNT_A1_ID}
    ...    p_destination_account_id=${ACCOUNT_A2_ID}    p_amount=200
    ...    p_date=2026-06-15    p_description=Teste Transfer API
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_transfer    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    ${transfer_id}=    Set Variable    ${resp.json()}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transfers?id=eq.${transfer_id}&select=origin_transaction_id,destination_transaction_id
    ...    headers=${headers}
    ${origin_tx}=    Set Variable    ${resp.json()[0]}[origin_transaction_id]
    ${dest_tx}=    Set Variable    ${resp.json()[0]}[destination_transaction_id]
    Should Not Be Equal    ${origin_tx}    ${NONE}
    Should Not Be Equal    ${dest_tx}    ${NONE}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transactions?id=eq.${origin_tx}&select=amount,account_id,type
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    -200
    Should Be Equal As Strings    ${resp.json()[0]}[account_id]    ${ACCOUNT_A1_ID}
    Should Be Equal As Strings    ${resp.json()[0]}[type]    transfer

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transactions?id=eq.${dest_tx}&select=amount,account_id,type
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    200
    Should Be Equal As Strings    ${resp.json()[0]}[account_id]    ${ACCOUNT_A2_ID}
    Should Be Equal As Strings    ${resp.json()[0]}[type]    transfer

Usuario B Nao Le Edita Ou Apaga Transfer De A Via REST Direto
    [Documentation]    RLS de "transfers" nunca tinha sido exercitada com REST
    ...                direto (só GET pós-criação pelo próprio dono era testado).
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_workspace_id=${WORKSPACE_A_ID}    p_origin_account_id=${ACCOUNT_A1_ID}
    ...    p_destination_account_id=${ACCOUNT_A2_ID}    p_amount=30
    ...    p_date=2026-06-16    p_description=Transfer Isolamento QA
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_transfer    headers=${headers_a}    json=${body}
    ${transfer_id}=    Set Variable    ${resp.json()}

    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transfers?id=eq.${transfer_id}    headers=${headers_b}
    Status Should Be    200    ${resp}
    Length Should Be    ${resp.json()}    0

    ${patch}=    Create Dictionary    description=Hackeado Pela B
    ${resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/transfers?id=eq.${transfer_id}    headers=${headers_b}    json=${patch}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transfers?id=eq.${transfer_id}&select=description    headers=${headers_a}
    Should Be Equal As Strings    ${resp.json()[0]}[description]    Transfer Isolamento QA

    ${resp}=    DELETE    url=${SUPABASE_URL}/rest/v1/transfers?id=eq.${transfer_id}    headers=${headers_b}
    Status Should Be    204    ${resp}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/transfers?id=eq.${transfer_id}&select=id    headers=${headers_a}
    Length Should Be    ${resp.json()}    1

Insert De Transacao Rejeita account_id De Outro Workspace (Regressao Do Fix)
    [Documentation]    ACHADO NESTE AUDIT, CORRIGIDO (migration 20260904160000)
    ...                — nova classe de vulnerabilidade, diferente das RPCs
    ...                SECURITY DEFINER sem checagem: a policy de INSERT em
    ...                "transactions" só conferia que o usuário é membro do
    ...                workspace_id enviado — nunca conferia que account_id (ou
    ...                credit_card_id/category_id) enviado junto realmente
    ...                pertence a esse mesmo workspace. Usuário A, usando SEU
    ...                PRÓPRIO workspace_id (passava a RLS), conseguia gravar
    ...                transação apontando pra account_id de OUTRO workspace —
    ...                o que create_transfer expôs aqui porque não faz checagem
    ...                própria (SECURITY INVOKER, delega 100% pra RLS). Fix:
    ...                policy de INSERT agora exige EXISTS checando que
    ...                accounts.workspace_id = transactions.workspace_id (e o
    ...                mesmo pra credit_card_id/category_id).
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${headers_b}=    Create Supabase Session    ${USER_B_TOKEN}
    ${body_acc_b}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta B QA    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_B_ID}
    ${resp_acc_b}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers_b}    json=${body_acc_b}
    ${account_b_id}=    Set Variable    ${resp_acc_b.json()}

    ${body}=    Create Dictionary
    ...    p_workspace_id=${WORKSPACE_A_ID}    p_origin_account_id=${ACCOUNT_A1_ID}
    ...    p_destination_account_id=${account_b_id}    p_amount=50
    ...    p_date=2026-06-15    p_description=Invasao Transfer
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_transfer    headers=${headers}    json=${body}
    ...    expected_status=any
    Status Should Not Be    200    ${resp}

Create Installment Transaction Divide Valor E Resto Fica Na Primeira Parcela
    [Documentation]    ACHADO: create_installment_transaction existe no banco mas
    ...                não tem NENHUM ponto de chamada na UI (grep confirma zero
    ...                uso em src/) — parcelamento não é possível pela interface
    ...                hoje, mesmo a função estando pronta e correta. Testado aqui
    ...                direto via RPC pra validar que a lógica em si funciona,
    ...                documentando o gap de wiring separadamente no plano.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body}=    Create Dictionary
    ...    p_workspace_id=${WORKSPACE_A_ID}    p_account_id=${ACCOUNT_A1_ID}
    ...    p_category_id=${NONE}    p_merchant_name=Compra Parcelada QA
    ...    p_amount_total=100    p_installments_count=3
    ...    p_first_due_date=2026-01-10    p_description=Compra Parcelada QA
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_installment_transaction    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    ${group_id}=    Set Variable    ${resp.json()}

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transactions?installment_group_id=eq.${group_id}&select=amount,installment_number,installment_total,date&order=installment_number
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    3
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    33.34
    Should Be Equal As Numbers    ${resp.json()[1]}[amount]    33.33
    Should Be Equal As Numbers    ${resp.json()[2]}[amount]    33.33
    Should Be Equal As Integers    ${resp.json()[0]}[installment_total]    3
    Should Contain    ${resp.json()[0]}[date]    2026-01-10
    Should Contain    ${resp.json()[1]}[date]    2026-02-10
    Should Contain    ${resp.json()[2]}[date]    2026-03-10

Get Balance Before Date Soma Corretamente E Ignora Transacoes Posteriores
    [Documentation]    Usa uma conta NOVA e dedicada (não reaproveita
    ...                ACCOUNT_A1/A2) pra não ter a soma contaminada pelas
    ...                transações criadas pelos testes anteriores desta suíte.
    ${headers}=    Create Supabase Session    ${USER_A_TOKEN}
    ${body_acc}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Saldo Isolada QA    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp_acc}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${body_acc}
    ${account_id}=    Set Variable    ${resp_acc.json()}

    ${income}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    account_id=${account_id}
    ...    amount=500    type=income    merchant_name=Antes Do Corte    date=2026-03-01T00:00:00Z
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${income}

    ${expense}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    account_id=${account_id}
    ...    amount=120    type=expense    merchant_name=Antes Do Corte 2    date=2026-03-05T00:00:00Z
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${expense}

    ${depois}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_A_ID}    account_id=${account_id}
    ...    amount=9999    type=income    merchant_name=Depois Do Corte    date=2026-04-01T00:00:00Z
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${depois}

    ${body}=    Create Dictionary
    ...    p_workspace_id=${WORKSPACE_A_ID}    p_date=2026-03-10T00:00:00Z    p_account_id=${account_id}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_balance_before_date    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    Should Be Equal As Numbers    ${resp.json()}    380


*** Keywords ***
Setup Transactions Test Users
    Setup Two Isolated Users
    ${headers_a}=    Create Supabase Session    ${USER_A_TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers_a}
    Set Suite Variable    ${WORKSPACE_A_ID}    ${resp.json()[0]}[id]

    ${body_1}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta API 1    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp_1}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers_a}    json=${body_1}
    Set Suite Variable    ${ACCOUNT_A1_ID}    ${resp_1.json()}

    ${body_2}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta API 2    p_type=checking
    ...    p_initial_balance=0    p_overdraft_limit=0    p_is_default=${False}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_A_ID}
    ${resp_2}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers_a}    json=${body_2}
    Set Suite Variable    ${ACCOUNT_A2_ID}    ${resp_2.json()}

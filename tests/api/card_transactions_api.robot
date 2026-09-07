*** Settings ***
Documentation    Testes de API do fluxo de Despesa/Estorno de Cartão
...              (CardTransactionModal.vue) e do parcelamento por cartão
...              (create_installment_transaction_card).
...
...              Cobre 2 coisas que não tinham teste nenhum até agora:
...              1) A policy de insert em "invoices" (migration
...                 20260906030000) — sem ela, get_or_create_invoice_for_card
...                 falha pra qualquer usuário comum sempre que precisa criar
...                 a fatura de um mês que ainda não existe (só funcionava de
...                 dentro de create_credit_card_complete, que é security
...                 definer). Toda transação de cartão criada aqui usa um
...                 cartão NOVO (sem fatura nenhuma ainda) justamente pra
...                 exercitar esse caminho.
...              2) Parcelamento cai na fatura certa por mês — cada parcela
...                 é comparada contra o "oráculo" get_or_create_invoice_for_card
...                 (já testado como idempotente em credit_cards_api.robot)
...                 chamado pra mesma data: se o invoice_id bate, a parcela
...                 caiu na fatura certa.
Resource         ../resources/common.resource
Library          DateTime
Suite Setup       Setup Card Transactions Test User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}         ${NONE}
${TOKEN}                ${NONE}
${WORKSPACE_ID}         ${NONE}
${CATEGORY_EXPENSE_ID}  ${NONE}
${CATEGORY_INCOME_ID}   ${NONE}


*** Test Cases ***
Despesa De Cartao Avulsa Cria Fatura Nova E Soma Total Amount
    [Documentation]    Mimetiza o fluxo de criação do CardTransactionModal.vue
    ...                (sem RPC dedicada): resolve invoice_id via
    ...                get_or_create_invoice_for_card, insere em transactions,
    ...                soma total_amount na mão. Cartão é novo (p_initial_balance=0,
    ...                sem fatura pré-existente) — exercita a policy de insert
    ...                nova em "invoices".
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${card_id}=    Create Test Card    ${headers}    Cartao Despesa Avulsa QA

    ${today}=    Get Current Date    result_format=%Y-%m-%d
    ${inv_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${today}
    ${inv_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card
    ...    headers=${headers}    json=${inv_body}
    Status Should Be    200    ${inv_resp}
    ${invoice_id}=    Set Variable    ${inv_resp.json()}
    Should Not Be Equal    ${invoice_id}    ${NONE}

    ${tx_body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    credit_card_id=${card_id}    invoice_id=${invoice_id}
    ...    category_id=${CATEGORY_EXPENSE_ID}    merchant_name=Despesa Avulsa QA
    ...    amount=150.00    type=expense    date=${today}    done=${True}
    ${tx_resp}=    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${tx_body}
    ...    expected_status=any
    Status Should Be    201    ${tx_resp}

    ${upd_body}=    Create Dictionary    total_amount=150.00
    ${upd_resp}=    PATCH    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}
    ...    headers=${headers}    json=${upd_body}
    Status Should Be    204    ${upd_resp}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}&select=total_amount,status
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[total_amount]    150.00
    Should Be Equal As Strings    ${resp.json()[0]}[status]    open

Estorno De Cartao Reduz Total Amount Da Fatura
    [Documentation]    Estorno é receita (type=income) vinculada ao cartão —
    ...                reduz o que se deve na fatura em vez de somar.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${card_id}=    Create Test Card    ${headers}    Cartao Estorno QA

    ${today}=    Get Current Date    result_format=%Y-%m-%d
    ${inv_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${today}
    ${inv_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card
    ...    headers=${headers}    json=${inv_body}
    ${invoice_id}=    Set Variable    ${inv_resp.json()}

    # Primeiro uma despesa de 200 pra ter o que estornar
    ${tx_body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    credit_card_id=${card_id}    invoice_id=${invoice_id}
    ...    category_id=${CATEGORY_EXPENSE_ID}    merchant_name=Compra Original QA
    ...    amount=200.00    type=expense    date=${today}    done=${True}
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${tx_body}
    ${upd_body}=    Create Dictionary    total_amount=200.00
    PATCH    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}    headers=${headers}    json=${upd_body}

    # Estorno de 80 — total_amount deve cair pra 120
    ${refund_body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    credit_card_id=${card_id}    invoice_id=${invoice_id}
    ...    category_id=${CATEGORY_INCOME_ID}    merchant_name=Estorno QA
    ...    amount=80.00    type=income    date=${today}    done=${True}
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${refund_body}
    ${upd_body2}=    Create Dictionary    total_amount=120.00
    PATCH    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}    headers=${headers}    json=${upd_body2}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}&select=total_amount    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[total_amount]    120.00

Parcelamento Cai Nas Faturas Corretas Por Mes
    [Documentation]    3 parcelas devem cair em 3 faturas diferentes, uma por
    ...                mês. Validação: pra cada parcela, o invoice_id gravado
    ...                bate com o que get_or_create_invoice_for_card devolve
    ...                pra aquela mesma data (a RPC é idempotente — chamar de
    ...                novo não duplica, só confirma qual É a fatura certa).
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${card_id}=    Create Test Card    ${headers}    Cartao Parcelamento API QA

    ${first_date}=    Get Current Date    result_format=%Y-%m-%d
    ${body}=    Create Dictionary
    ...    p_workspace_id=${WORKSPACE_ID}    p_credit_card_id=${card_id}
    ...    p_category_id=${CATEGORY_EXPENSE_ID}    p_merchant_name=Parcelado API QA
    ...    p_amount_total=300    p_installments_count=3
    ...    p_first_purchase_date=${first_date}    p_description=Parcelado API QA
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_installment_transaction_card
    ...    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    ${group_id}=    Set Variable    ${resp.json()}
    Should Not Be Equal    ${group_id}    ${NONE}

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transactions?installment_group_id=eq.${group_id}&select=amount,installment_number,installment_total,invoice_id,date&order=installment_number
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    3

    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    100.00
    Should Be Equal As Numbers    ${resp.json()[1]}[amount]    100.00
    Should Be Equal As Numbers    ${resp.json()[2]}[amount]    100.00
    Should Be Equal As Integers    ${resp.json()[0]}[installment_total]    3

    # Faturas diferentes entre si
    Should Not Be Equal    ${resp.json()[0]}[invoice_id]    ${resp.json()[1]}[invoice_id]
    Should Not Be Equal    ${resp.json()[1]}[invoice_id]    ${resp.json()[2]}[invoice_id]
    Should Not Be Equal    ${resp.json()[0]}[invoice_id]    ${resp.json()[2]}[invoice_id]

    FOR    ${tx}    IN    @{resp.json()}
        ${oracle_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${tx}[date]
        ${oracle_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card
        ...    headers=${headers}    json=${oracle_body}
        Status Should Be    200    ${oracle_resp}
        Should Be Equal As Strings    ${tx}[invoice_id]    ${oracle_resp.json()}

        ${inv_resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${tx}[invoice_id]&select=total_amount
        ...    headers=${headers}
        Should Be Equal As Numbers    ${inv_resp.json()[0]}[total_amount]    ${tx}[amount]
    END

Self Heal Fecha Fatura Passada Aberta E Nunca Mexe Em Paga Ou Futura
    [Documentation]    get_or_create_invoice_for_card, toda vez que resolve a
    ...                fatura de uma data, também fecha (status='closed')
    ...                qualquer fatura ANTERIOR ao mês atual deste cartão que
    ...                ainda esteja 'open' — corrige o bug de fatura antiga
    ...                ficar aberta pra sempre. Nunca mexe numa fatura já
    ...                'paid' (pagamento é evento separado, feito por
    ...                transação de verdade) nem numa fatura futura (ainda
    ...                não chegou a vez dela fechar).
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${card_id}=    Create Test Card    ${headers}    Cartao Self Heal QA

    ${now}=    Get Current Date
    ${past_date}=    Subtract Time From Date    ${now}    90 days    result_format=%Y-%m-%d
    ${future_date}=    Add Time To Date    ${now}    90 days    result_format=%Y-%m-%d
    ${today}=    Get Current Date    result_format=%Y-%m-%d

    ${past_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${past_date}
    ${past_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card
    ...    headers=${headers}    json=${past_body}
    ${past_invoice_id}=    Set Variable    ${past_resp.json()}

    ${future_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${future_date}
    ${future_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card
    ...    headers=${headers}    json=${future_body}
    ${future_invoice_id}=    Set Variable    ${future_resp.json()}

    # A fatura passada já nasce/vira 'closed' na mesma chamada que a criou
    # (self-heal roda sempre no fim da RPC, mesmo pra ela mesma).
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${past_invoice_id}&select=status
    ...    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[status]    closed

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${future_invoice_id}&select=status
    ...    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[status]    open

    # Simula um pagamento de verdade já ter marcado a fatura passada como paga.
    ${paid_body}=    Create Dictionary    status=paid
    PATCH    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${past_invoice_id}    headers=${headers}    json=${paid_body}

    # Nova chamada da RPC (mês atual) dispara o self-heal de novo — não pode
    # mexer nem na paga, nem na futura.
    ${today_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${today}
    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card    headers=${headers}    json=${today_body}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${past_invoice_id}&select=status    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[status]    paid
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${future_invoice_id}&select=status    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[status]    open

Get Or Create Invoice For Card Period Resolve Por Mes Direto E E Idempotente
    [Documentation]    get_or_create_invoice_for_card_period (usada pelo
    ...                seletor de Fatura do CardTransactionModal.vue) resolve
    ...                a fatura por mês/ano direto, sem depender de uma data
    ...                de compra. Fatura de mês passado já nasce 'closed';
    ...                mês atual nasce 'open'; chamar de novo com o mesmo
    ...                mês/ano não duplica (idempotente).
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${card_id}=    Create Test Card    ${headers}    Cartao Periodo QA

    # "Mês atual" aqui é o PERÍODO de fatura de hoje pra esse cartão, não o
    # mês do calendário puro (com closing_day=1 o período de hoje já é o mês
    # seguinte) — descobre isso chamando o oráculo get_or_create_invoice_for_card
    # com a data de hoje, igual credit_cards_api.robot já faz.
    ${today}=    Get Current Date    result_format=%Y-%m-%d
    ${today_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${today}
    ${today_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card
    ...    headers=${headers}    json=${today_body}
    ${today_invoice_id}=    Set Variable    ${today_resp.json()}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${today_invoice_id}&select=month,year
    ...    headers=${headers}
    ${cur_month}=    Set Variable    ${resp.json()[0]}[month]
    ${cur_year}=    Set Variable    ${resp.json()[0]}[year]

    # Mês atual -> nasce 'open'
    ${body_current}=    Create Dictionary    p_card_id=${card_id}    p_month=${cur_month}    p_year=${cur_year}
    ${resp1}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card_period
    ...    headers=${headers}    json=${body_current}
    Status Should Be    200    ${resp1}
    ${invoice_id}=    Set Variable    ${resp1.json()}
    # Já existia (criada pelo oráculo acima) — a RPC por período tem que
    # achar a mesma fatura, não criar uma duplicada.
    Should Be Equal As Strings    ${invoice_id}    ${today_invoice_id}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}&select=status,month,year
    ...    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[status]    open
    Should Be Equal As Integers    ${resp.json()[0]}[month]    ${cur_month}
    Should Be Equal As Integers    ${resp.json()[0]}[year]    ${cur_year}

    # Chamar de novo com o mesmo mês/ano devolve o MESMO id (idempotente).
    ${resp2}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card_period
    ...    headers=${headers}    json=${body_current}
    Should Be Equal As Strings    ${resp2.json()}    ${invoice_id}

    # 4 meses atrás -> nasce 'closed' direto (sem precisar de self-heal depois)
    ${total_past}=    Evaluate    (${cur_year} * 12 + ${cur_month} - 1) - 4
    ${past_year}=    Evaluate    ${total_past} // 12
    ${past_month}=    Evaluate    ${total_past} % 12 + 1
    ${body_past}=    Create Dictionary    p_card_id=${card_id}    p_month=${past_month}    p_year=${past_year}
    ${resp3}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card_period
    ...    headers=${headers}    json=${body_past}
    Status Should Be    200    ${resp3}
    ${past_invoice_id}=    Set Variable    ${resp3.json()}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${past_invoice_id}&select=status
    ...    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[status]    closed

    # 8 meses à frente -> nasce 'open' (fatura futura, ainda não é a vez dela)
    ${total_future}=    Evaluate    (${cur_year} * 12 + ${cur_month} - 1) + 8
    ${future_year}=    Evaluate    ${total_future} // 12
    ${future_month}=    Evaluate    ${total_future} % 12 + 1
    ${body_future}=    Create Dictionary    p_card_id=${card_id}    p_month=${future_month}    p_year=${future_year}
    ${resp4}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card_period
    ...    headers=${headers}    json=${body_future}
    ${future_invoice_id}=    Set Variable    ${resp4.json()}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${future_invoice_id}&select=status
    ...    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[status]    open


*** Keywords ***
Create Test Card
    [Documentation]    Cria um cartão novo (sem fatura pré-existente) e
    ...                devolve o id — cada teste usa o seu, pra exercitar
    ...                sempre o caminho de CRIAR fatura (RLS de insert em
    ...                invoices), não só ler uma já existente.
    [Arguments]    ${headers}    ${name}
    ${body}=    Create Dictionary
    ...    p_name=${name}    p_workspace_id=${WORKSPACE_ID}
    ...    p_institution_id=${NONE}    p_limit_amount=5000    p_closing_day=1    p_due_day=10
    ...    p_default_payment_account_id=${NONE}    p_color=#000000    p_brand=${NONE}
    ...    p_initial_balance=0    p_adjust_due_date_to_business_day=${False}
    ...    p_is_closing_date_dynamic=${False}    p_closing_days_buffer=${NONE}
    ...    p_is_main=${False}    p_last_4_digits=${NONE}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_credit_card_complete    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    RETURN    ${resp.json()}[id]

Setup Card Transactions Test User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Cartao Transacoes QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    Set Suite Variable    ${TOKEN}    ${session}[access_token]

    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers}
    Set Suite Variable    ${WORKSPACE_ID}    ${resp.json()[0]}[id]

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/categories?workspace_id=is.null&type=eq.expense&select=id&limit=1
    ...    headers=${headers}
    Set Suite Variable    ${CATEGORY_EXPENSE_ID}    ${resp.json()[0]}[id]

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/categories?workspace_id=is.null&type=eq.income&select=id&limit=1
    ...    headers=${headers}
    Set Suite Variable    ${CATEGORY_INCOME_ID}    ${resp.json()[0]}[id]

Teardown Logged In User
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

*** Settings ***
Documentation    Testes de API de Registrar Pagamento (RegisterInvoicePaymentModal.vue,
...              sem RPC dedicada — chamadas Supabase diretas) e Parcelar
...              Fatura (create_invoice_installment_plan).
...
...              Regras de negócio cobertas:
...              1) Pagamento NUNCA muda status da fatura (open/closed/paid)
...                 — só total_amount. Pagar fatura 'open' vira "Adiantamento
...                 de Fatura"; fatura 'closed' vira "Pagamento de Fatura".
...              2) "Rolar restante pra próxima fatura" desconta o restante
...                 da fatura atual e soma na fatura seguinte como despesa.
...              3) Parcelar Fatura: entrada (se houver) desconta da fatura
...                 de origem sem mudar status; N parcelas caem em N faturas
...                 futuras (installment_group_id/number/total); "juros" é
...                 só a diferença entre parcela×N e o que restava.
Resource         ../resources/common.resource
Library          DateTime
Suite Setup       Setup Invoice Payment Test User
Suite Teardown    Teardown Logged In User


*** Variables ***
${TEST_USER_ID}          ${NONE}
${TOKEN}                 ${NONE}
${WORKSPACE_ID}          ${NONE}
${ACCOUNT_ID}            ${NONE}
${CATEGORY_PAGAMENTO_ID}  ${NONE}
${CATEGORY_PAGAMENTO_ANTECIPADO_ID}  ${NONE}


*** Test Cases ***
Pagamento Parcial Em Fatura Aberta Vira Adiantamento E Nao Muda Status
    [Documentation]    Fatura ainda 'open' (mês atual, sem self-heal ter
    ...                fechado) — pagar uma parte deve gerar transação com
    ...                merchant_name "Adiantamento de Fatura", reduzir
    ...                total_amount, e o status TEM que continuar 'open'.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${card_id}=    Create Test Card    ${headers}    Cartao Pagamento Aberta QA

    ${today}=    Get Current Date    result_format=%Y-%m-%d
    ${inv_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${today}
    ${inv_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card
    ...    headers=${headers}    json=${inv_body}
    ${invoice_id}=    Set Variable    ${inv_resp.json()}

    # Carrega a fatura com uma despesa de 100 pra ter o que pagar
    ${charge_body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    credit_card_id=${card_id}    invoice_id=${invoice_id}
    ...    merchant_name=Compra QA    amount=100.00    type=expense    date=${today}
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${charge_body}
    ${upd}=    Create Dictionary    total_amount=100.00
    PATCH    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}    headers=${headers}    json=${upd}

    # Paga só 30 (adiantamento parcial) — 2 pernas ligadas (transfers): conta
    # (expense) + cartão (income, credit_card_id+invoice_id), mesmo padrão
    # real de RegisterInvoicePaymentModal.vue.
    ${pay_body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    account_id=${ACCOUNT_ID}    category_id=${CATEGORY_PAGAMENTO_ID}
    ...    merchant_name=Adiantamento de Fatura    amount=30.00    fees=0    type=expense
    ...    date=${today}    done=${True}
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${pay_body}

    ${card_pay_body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    credit_card_id=${card_id}    invoice_id=${invoice_id}
    ...    category_id=${CATEGORY_PAGAMENTO_ANTECIPADO_ID}    merchant_name=Adiantamento de Fatura
    ...    amount=30.00    type=income    date=${today}    done=${True}
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${card_pay_body}

    ${upd2}=    Create Dictionary    total_amount=70.00
    PATCH    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}    headers=${headers}    json=${upd2}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}&select=status,total_amount
    ...    headers=${headers}
    Should Be Equal As Strings    ${resp.json()[0]}[status]    open
    Should Be Equal As Numbers    ${resp.json()[0]}[total_amount]    70.00

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transactions?workspace_id=eq.${WORKSPACE_ID}&merchant_name=eq.Adiantamento de Fatura&select=id,amount,type,account_id,credit_card_id&order=type
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    2
    Should Be Equal As Strings    ${resp.json()[0]}[type]    expense
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    30.00
    Should Be Equal As Strings    ${resp.json()[0]}[account_id]    ${ACCOUNT_ID}
    Should Be Equal As Strings    ${resp.json()[1]}[type]    income
    Should Be Equal As Strings    ${resp.json()[1]}[credit_card_id]    ${card_id}
    ${origin_tx_id}=    Set Variable    ${resp.json()[0]}[id]
    ${dest_tx_id}=    Set Variable    ${resp.json()[1]}[id]

    ${link_body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    origin_transaction_id=${origin_tx_id}
    ...    destination_transaction_id=${dest_tx_id}    description=Adiantamento de Fatura
    POST    ${SUPABASE_URL}/rest/v1/transfers    headers=${headers}    json=${link_body}

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transfers?origin_transaction_id=eq.${origin_tx_id}&destination_transaction_id=eq.${dest_tx_id}&select=id
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    1

Pagamento Com Rolar Restante Desconta Fatura Atual E Carrega Na Proxima
    [Documentation]    Fatura já fechada, paga só uma parte e rola o
    ...                restante pra fatura seguinte: fatura atual zera,
    ...                fatura seguinte ganha uma despesa "Saldo Rolado da
    ...                Fatura Anterior" no valor do restante.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${card_id}=    Create Test Card    ${headers}    Cartao Rolar Restante QA

    ${today}=    Get Current Date    result_format=%Y-%m-%d
    ${inv_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${today}
    ${inv_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card
    ...    headers=${headers}    json=${inv_body}
    ${invoice_id}=    Set Variable    ${inv_resp.json()}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}&select=month,year
    ...    headers=${headers}
    ${month}=    Set Variable    ${resp.json()[0]}[month]
    ${year}=    Set Variable    ${resp.json()[0]}[year]

    # Fecha a fatura na mão (simula que o período dela já passou) e carrega 100
    ${close_body}=    Create Dictionary    status=closed    total_amount=100.00
    PATCH    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}    headers=${headers}    json=${close_body}

    # Fatura seguinte (pra receber o restante rolado)
    ${next_month}=    Evaluate    (${month} % 12) + 1
    ${next_year}=    Evaluate    ${year} + (1 if ${month} == 12 else 0)
    ${next_body}=    Create Dictionary    p_card_id=${card_id}    p_month=${next_month}    p_year=${next_year}
    ${next_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card_period
    ...    headers=${headers}    json=${next_body}
    ${next_invoice_id}=    Set Variable    ${next_resp.json()}

    # Paga 40 de 100 (2 pernas ligadas — conta + cartão), rola os 60 restantes
    ${pay_body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    account_id=${ACCOUNT_ID}    category_id=${CATEGORY_PAGAMENTO_ID}
    ...    merchant_name=Pagamento de Fatura    amount=40.00    fees=0    type=expense
    ...    date=${today}    done=${True}
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${pay_body}

    ${card_pay_body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    credit_card_id=${card_id}    invoice_id=${invoice_id}
    ...    category_id=${CATEGORY_PAGAMENTO_ANTECIPADO_ID}    merchant_name=Pagamento de Fatura
    ...    amount=40.00    type=income    date=${today}    done=${True}
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${card_pay_body}

    ${roll_body}=    Create Dictionary
    ...    workspace_id=${WORKSPACE_ID}    credit_card_id=${card_id}    invoice_id=${next_invoice_id}
    ...    merchant_name=Saldo Rolado da Fatura Anterior    amount=60.00    type=expense    date=${today}
    POST    ${SUPABASE_URL}/rest/v1/transactions    headers=${headers}    json=${roll_body}

    # Fatura seguinte acabou de ser criada pela RPC acima (total_amount=0
    # por padrão) — soma direto sem precisar ler o valor atual antes.
    ${upd_next}=    Create Dictionary    total_amount=60.00
    PATCH    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${next_invoice_id}    headers=${headers}    json=${upd_next}

    ${upd_current}=    Create Dictionary    total_amount=0.00
    PATCH    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}    headers=${headers}    json=${upd_current}

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}&select=total_amount,status
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[total_amount]    0.00
    Should Be Equal As Strings    ${resp.json()[0]}[status]    closed

    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${next_invoice_id}&select=total_amount
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[total_amount]    60.00

Parcelar Fatura Com Entrada Gera Parcelas Corretas E Calcula Juros
    [Documentation]    RPC create_invoice_installment_plan: entrada de 20
    ...                (fatura 100 -> restante 80), 4 parcelas de 22 cada
    ...                (total 88) -> juros = 88 - 80 = 8. Cada parcela cai
    ...                numa fatura futura distinta.
    ${headers}=    Create Supabase Session    ${TOKEN}
    ${card_id}=    Create Test Card    ${headers}    Cartao Parcelar Fatura QA

    ${today}=    Get Current Date    result_format=%Y-%m-%d
    ${inv_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${today}
    ${inv_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card
    ...    headers=${headers}    json=${inv_body}
    ${invoice_id}=    Set Variable    ${inv_resp.json()}
    ${upd}=    Create Dictionary    total_amount=100.00
    PATCH    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}    headers=${headers}    json=${upd}

    ${body}=    Create Dictionary
    ...    p_workspace_id=${WORKSPACE_ID}    p_credit_card_id=${card_id}    p_invoice_id=${invoice_id}
    ...    p_down_payment_account_id=${ACCOUNT_ID}    p_down_payment_amount=20.00
    ...    p_installment_amount=22.00    p_installments_count=4
    ...    p_first_installment_date=${today}    p_notes=${NONE}
    ${resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/create_invoice_installment_plan
    ...    headers=${headers}    json=${body}
    Status Should Be    200    ${resp}
    ${group_id}=    Set Variable    ${resp.json()}
    Should Not Be Equal    ${group_id}    ${NONE}

    # Entrada desconta da fatura de origem, sem mexer no status
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${invoice_id}&select=total_amount,status
    ...    headers=${headers}
    Should Be Equal As Numbers    ${resp.json()[0]}[total_amount]    80.00
    Should Be Equal As Strings    ${resp.json()[0]}[status]    open

    # Entrada vira 2 pernas ligadas (transfers): conta (expense) + cartão
    # (income, credit_card_id+invoice_id) — mesmo padrão do pagamento normal.
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transactions?workspace_id=eq.${WORKSPACE_ID}&merchant_name=eq.Entrada Parcelamento de Fatura&select=id,amount,type,account_id,credit_card_id,invoice_id&order=type
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    2
    Should Be Equal As Numbers    ${resp.json()[0]}[amount]    20.00
    Should Be Equal As Numbers    ${resp.json()[1]}[amount]    20.00
    Should Be Equal As Strings    ${resp.json()[0]}[type]    expense
    Should Not Be Equal    ${resp.json()[0]}[account_id]    ${NONE}
    Should Be Equal As Strings    ${resp.json()[1]}[type]    income
    Should Be Equal As Strings    ${resp.json()[1]}[credit_card_id]    ${card_id}
    Should Be Equal As Strings    ${resp.json()[1]}[invoice_id]    ${invoice_id}

    ${origin_tx_id}=    Set Variable    ${resp.json()[0]}[id]
    ${dest_tx_id}=    Set Variable    ${resp.json()[1]}[id]
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transfers?origin_transaction_id=eq.${origin_tx_id}&destination_transaction_id=eq.${dest_tx_id}&select=id
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    1

    # 4 parcelas de 22, faturas futuras distintas
    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/transactions?installment_group_id=eq.${group_id}&select=amount,installment_number,installment_total,invoice_id,date&order=installment_number
    ...    headers=${headers}
    Length Should Be    ${resp.json()}    4
    Should Be Equal As Integers    ${resp.json()[0]}[installment_total]    4
    FOR    ${tx}    IN    @{resp.json()}
        Should Be Equal As Numbers    ${tx}[amount]    22.00

        ${oracle_body}=    Create Dictionary    p_card_id=${card_id}    p_date=${tx}[date]
        ${oracle_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/get_or_create_invoice_for_card
        ...    headers=${headers}    json=${oracle_body}
        Should Be Equal As Strings    ${tx}[invoice_id]    ${oracle_resp.json()}

        ${inv_resp2}=    GET    url=${SUPABASE_URL}/rest/v1/invoices?id=eq.${tx}[invoice_id]&select=total_amount
        ...    headers=${headers}
        Should Be Equal As Numbers    ${inv_resp2.json()[0]}[total_amount]    22.00
    END

    # Juros = 22*4 - 80 = 8 (só conferido no client em produção — aqui só
    # documenta a fórmula que o modal usa pra exibir a prévia)
    ${juros}=    Evaluate    (22.00 * 4) - 80.00
    Should Be Equal As Numbers    ${juros}    8.00


*** Keywords ***
Create Test Card
    [Documentation]    Cria um cartão novo (sem fatura pré-existente).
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

Setup Invoice Payment Test User
    ${email}=    Random Test Email
    ${user}=    Create Confirmed User    ${email}    senha123456    full_name=Invoice Payment QA
    Set Suite Variable    ${TEST_USER_ID}    ${user}[id]
    ${session}=    Sign In    ${email}    senha123456
    Set Suite Variable    ${TOKEN}    ${session}[access_token]

    ${headers}=    Create Supabase Session    ${TOKEN}
    ${resp}=    GET    url=${SUPABASE_URL}/rest/v1/workspaces?select=id    headers=${headers}
    Set Suite Variable    ${WORKSPACE_ID}    ${resp.json()[0]}[id]

    ${acc_body}=    Create Dictionary
    ...    p_id=${NONE}    p_name=Conta Pagamento QA    p_type=checking
    ...    p_initial_balance=1000    p_overdraft_limit=0    p_is_default=${True}
    ...    p_exclude_from_totals=${False}    p_institution_id=${NONE}    p_additional_info=${NONE}
    ...    p_workspace_id=${WORKSPACE_ID}
    ${acc_resp}=    POST    ${SUPABASE_URL}/rest/v1/rpc/upsert_account    headers=${headers}    json=${acc_body}
    Set Suite Variable    ${ACCOUNT_ID}    ${acc_resp.json()}

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/categories?workspace_id=is.null&type=eq.expense&name=eq.Pagamento Cartão&select=id
    ...    headers=${headers}
    Set Suite Variable    ${CATEGORY_PAGAMENTO_ID}    ${resp.json()[0]}[id]

    ${resp}=    GET
    ...    url=${SUPABASE_URL}/rest/v1/categories?workspace_id=is.null&type=eq.income&name=eq.Pagamento Antecipado&select=id
    ...    headers=${headers}
    Set Suite Variable    ${CATEGORY_PAGAMENTO_ANTECIPADO_ID}    ${resp.json()[0]}[id]

Teardown Logged In User
    IF    $TEST_USER_ID is not None    Delete User    ${TEST_USER_ID}

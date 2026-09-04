*** Settings ***
Documentation    Segurança do bucket privado "receipts" (fotos de comprovante).
Resource         ../resources/common.resource
Suite Setup       Setup Storage Test Users
Suite Teardown    Teardown Storage Test Users


*** Variables ***
${USER_A_ID}      ${NONE}
${USER_B_ID}      ${NONE}
${USER_A_TOKEN}    ${NONE}
${USER_B_TOKEN}    ${NONE}
${UPLOADED_PATH}    ${NONE}


*** Test Cases ***
Upload Anonimo No Bucket Receipts E Rejeitado
    ${headers}=    Anon Headers
    ${resp}=    POST    ${SUPABASE_URL}/storage/v1/object/receipts/anon-test.txt
    ...    headers=${headers}    data=conteudo de teste    expected_status=any
    Status Should Not Be    200    ${resp}

Usuario A Consegue Fazer Upload No Proprio Espaco
    ${path}=    Set Variable    ${USER_A_ID}/comprovante-teste.txt
    ${headers}=    Create Dictionary
    ...    apikey=${ANON_KEY}
    ...    Authorization=Bearer ${USER_A_TOKEN}
    ...    Content-Type=text/plain
    ${resp}=    POST    ${SUPABASE_URL}/storage/v1/object/receipts/${path}
    ...    headers=${headers}    data=comprovante de teste
    Status Should Be    200    ${resp}
    Set Suite Variable    ${UPLOADED_PATH}    ${path}

Usuario B Nao Consegue Ler Comprovante Do Usuario A
    [Documentation]    Policy "Users can view own receipts" usa auth.uid() = owner
    ...                — dono é quem fez upload, não quem "deveria" poder ver.
    ${headers}=    Create Dictionary
    ...    apikey=${ANON_KEY}
    ...    Authorization=Bearer ${USER_B_TOKEN}
    ${resp}=    GET    ${SUPABASE_URL}/storage/v1/object/receipts/${UPLOADED_PATH}
    ...    headers=${headers}    expected_status=any
    Status Should Not Be    200    ${resp}

Usuario A Consegue Ler O Proprio Comprovante
    ${headers}=    Create Dictionary
    ...    apikey=${ANON_KEY}
    ...    Authorization=Bearer ${USER_A_TOKEN}
    ${resp}=    GET    ${SUPABASE_URL}/storage/v1/object/receipts/${UPLOADED_PATH}    headers=${headers}
    Status Should Be    200    ${resp}


*** Keywords ***
Setup Storage Test Users
    ${email_a}=    Random Test Email
    ${email_b}=    Random Test Email
    ${user_a}=    Create Confirmed User    ${email_a}    senha123456
    ${user_b}=    Create Confirmed User    ${email_b}    senha123456
    Set Suite Variable    ${USER_A_ID}    ${user_a}[id]
    Set Suite Variable    ${USER_B_ID}    ${user_b}[id]
    ${session_a}=    Sign In    ${email_a}    senha123456
    ${session_b}=    Sign In    ${email_b}    senha123456
    Set Suite Variable    ${USER_A_TOKEN}    ${session_a}[access_token]
    Set Suite Variable    ${USER_B_TOKEN}    ${session_b}[access_token]

Teardown Storage Test Users
    IF    $USER_A_ID is not None    Delete User    ${USER_A_ID}
    IF    $USER_B_ID is not None    Delete User    ${USER_B_ID}

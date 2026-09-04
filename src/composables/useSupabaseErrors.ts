export const useSupabaseErrors = () => {
  const errorMessages: Record<string, string> = {
    // Auth errors
    anonymous_provider_disabled: 'Login anônimo está desabilitado.',
    bad_code_verifier: 'Erro de verificação de código. Tente novamente.',
    bad_json: 'Dados inválidos enviados.',
    bad_jwt: 'Token de autenticação inválido.',
    bad_oauth_callback: 'Erro no callback do OAuth.',
    bad_oauth_state: 'Estado OAuth inválido.',
    captcha_failed: 'Verificação CAPTCHA falhou.',
    conflict: 'Conflito de dados. Tente novamente.',
    email_address_invalid: 'Endereço de email inválido.',
    email_address_not_authorized: 'Email não autorizado para envio.',
    email_conflict_identity_not_deletable: 'Não é possível desvincular esta identidade.',
    email_exists: 'Este email já está cadastrado.',
    email_not_confirmed: 'Email não confirmado. Verifique sua caixa de entrada.',
    email_provider_disabled: 'Cadastro por email está desabilitado.',
    flow_state_expired: 'Sessão expirada. Faça login novamente.',
    flow_state_not_found: 'Sessão não encontrada. Faça login novamente.',
    hook_payload_invalid_content_type: 'Tipo de conteúdo inválido.',
    hook_payload_over_size_limit: 'Dados excedem o limite de tamanho.',
    hook_timeout: 'Tempo limite excedido.',
    hook_timeout_after_retry: 'Tempo limite excedido após tentativas.',
    identity_already_exists: 'Identidade já existe.',
    identity_not_found: 'Identidade não encontrada.',
    insufficient_aal: 'Nível de autenticação insuficiente.',
    invalid_credentials: 'Credenciais inválidas.',
    invite_not_found: 'Convite expirado ou já utilizado.',
    manual_linking_disabled: 'Vinculação manual desabilitada.',
    mfa_challenge_expired: 'Desafio MFA expirado.',
    mfa_factor_name_conflict: 'Nome do fator MFA já existe.',
    mfa_factor_not_found: 'Fator MFA não encontrado.',
    mfa_ip_address_mismatch: 'Endereço IP não coincide.',
    mfa_phone_enroll_not_enabled: 'Cadastro MFA por telefone desabilitado.',
    mfa_phone_verify_not_enabled: 'Verificação MFA por telefone desabilitada.',
    mfa_totp_enroll_not_enabled: 'Cadastro MFA TOTP desabilitado.',
    mfa_totp_verify_not_enabled: 'Verificação MFA TOTP desabilitada.',
    mfa_verification_failed: 'Verificação MFA falhou. Código incorreto.',
    mfa_verification_rejected: 'Verificação MFA rejeitada.',
    mfa_verified_factor_exists: 'Fator MFA verificado já existe.',
    mfa_web_authn_enroll_not_enabled: 'Cadastro WebAuthn desabilitado.',
    mfa_web_authn_verify_not_enabled: 'Verificação WebAuthn desabilitada.',
    no_authorization: 'Autorização necessária.',
    not_admin: 'Acesso de administrador necessário.',
    oauth_provider_not_supported: 'Provedor OAuth não suportado.',
    otp_disabled: 'Login por código está desabilitado.',
    otp_expired: 'Código expirado. Solicite um novo.',
    over_email_send_rate_limit: 'Muitos emails enviados. Aguarde antes de tentar novamente.',
    over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos.',
    over_sms_send_rate_limit: 'Muitos SMS enviados. Aguarde antes de tentar novamente.',
    phone_exists: 'Este telefone já está cadastrado.',
    phone_not_confirmed: 'Telefone não confirmado.',
    phone_provider_disabled: 'Cadastro por telefone está desabilitado.',
    provider_disabled: 'Provedor desabilitado.',
    provider_email_needs_verification: 'Email precisa ser verificado.',
    reauthentication_needed: 'Reautenticação necessária para alterar senha.',
    reauthentication_not_valid: 'Código de reautenticação incorreto.',
    refresh_token_already_used: 'Token de atualização já foi usado.',
    refresh_token_not_found: 'Sessão não encontrada.',
    request_timeout: 'Tempo limite da requisição. Tente novamente.',
    same_password: 'A nova senha deve ser diferente da atual.',
    saml_assertion_no_email: 'Email não encontrado na resposta SAML.',
    saml_assertion_no_user_id: 'ID do usuário não encontrado na resposta SAML.',
    saml_entity_id_mismatch: 'ID da entidade SAML não coincide.',
    saml_idp_already_exists: 'Provedor SAML já existe.',
    saml_idp_not_found: 'Provedor SAML não encontrado.',
    saml_metadata_fetch_failed: 'Falha ao buscar metadados SAML.',
    saml_provider_disabled: 'SSO SAML está desabilitado.',
    saml_relay_state_expired: 'Estado SAML expirado. Faça login novamente.',
    saml_relay_state_not_found: 'Estado SAML não encontrado.',
    session_expired: 'Sessão expirada. Faça login novamente.',
    session_not_found: 'Sessão não encontrada.',
    signup_disabled: 'Cadastro de novas contas está desabilitado.',
    single_identity_not_deletable: 'Não é possível remover a única identidade do usuário.',
    sms_send_failed: 'Falha ao enviar SMS.',
    sso_domain_already_exists: 'Domínio SSO já existe.',
    sso_provider_not_found: 'Provedor SSO não encontrado.',
    too_many_enrolled_mfa_factors: 'Muitos fatores MFA cadastrados.',
    unexpected_audience: 'Audiência inesperada.',
    unexpected_failure: 'Erro inesperado. Tente novamente.',
    user_already_exists: 'Usuário já existe.',
    user_banned: 'Usuário banido temporariamente.',
    user_not_found: 'Usuário não encontrado.',
    user_sso_managed: 'Usuário gerenciado por SSO. Não é possível alterar.',
    validation_failed: 'Dados fornecidos são inválidos.',
    weak_password: 'Senha muito fraca. Use uma senha mais forte.',
    
    // Common password messages
    'Password should be at least 6 characters': 'A senha deve ter pelo menos 6 caracteres.',
    'Invalid login credentials': 'Email ou senha incorretos.',
    'Email not confirmed': 'Email não confirmado. Verifique sua caixa de entrada.',
    'User not found': 'Usuário não encontrado.',
    'Invalid email': 'Email inválido.',
    'Password is too weak': 'Senha muito fraca.',
    'Signup is disabled': 'Cadastro está desabilitado.',
  }

  const translateError = (error: any): string => {
    if (!error) return 'Erro desconhecido'
    
    // Check if error has a code property
    if (error.code && errorMessages[error.code]) {
      return errorMessages[error.code]
    }
    
    // Check if error message matches any known messages
    if (error.message && errorMessages[error.message]) {
      return errorMessages[error.message]
    }
    
    // Return original message if no translation found
    return error.message || 'Erro desconhecido'
  }

  return {
    translateError
  }
}

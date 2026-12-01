// Cadastro aberto ou fechado (public.app_settings.signups_enabled).
// Quem barra de verdade é o hook Before User Created do Supabase Auth; aqui é
// só para a tela esconder o "Cadastrar" e avisar antes de a pessoa preencher.
import { supabase } from '@/lib/supabase'

export async function fetchSignupsOpen(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('signups_open')
    if (error) throw error
    return data !== false
  } catch (err) {
    // Sem a resposta, a tela segue como aberta; o hook continua barrando.
    console.warn('[signupGate] não foi possível ler signups_open', err)
    return true
  }
}

// Erro que o Supabase Auth devolve na URL ao voltar do Google
// (?error_description=... ou #error_description=...).
export function oauthErrorFromUrl(location: Pick<Location, 'search' | 'hash'>): string | null {
  const sources = [location.search, location.hash.replace(/^#/, '?')]
  for (const source of sources) {
    const params = new URLSearchParams(source)
    const description = params.get('error_description')
    if (description) return description
    if (params.get('error')) return 'Não foi possível entrar com o Google.'
  }
  return null
}

// O Supabase pode ser acessado direto (<ref>.supabase.co) ou por um proxy
// (api-domus.fwahl.me, Worker domus-proxy). O service worker precisa reconhecer
// os dois: dado de Storage e consultas REST seguem regras próprias (privacidade
// e cache offline) e não podem escapar só porque o host mudou.

/** Host de uma URL configurada, ou '' se vazia/inválida. */
export const hostnameOf = (url: string | undefined | null): string => {
  if (!url) return '';
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

/** O host é do Supabase: *.supabase.co ou o host da URL configurada (proxy/local). */
export const isSupabaseHostname = (hostname: string, configuredUrl: string | undefined | null): boolean => {
  if (hostname.endsWith('.supabase.co')) return true;
  const configured = hostnameOf(configuredUrl);
  return configured !== '' && hostname === configured;
};

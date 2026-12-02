// useToast falso: guarda [tipo, mensagem].
export const toasts: Array<[string, string]> = []
export const resetToasts = () => { toasts.length = 0 }
export const useToast = () => ({
  success: (m: string) => { toasts.push(['success', m]) },
  error: (m: string) => { toasts.push(['error', m]) },
  warning: (m: string) => { toasts.push(['warning', m]) },
})

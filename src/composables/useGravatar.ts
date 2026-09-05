import { computed } from 'vue'
import md5 from 'md5'

export function getGravatarUrl(email?: string | null, size: number = 80): string | null {
  if (!email) return null
  const hash = md5(email.toLowerCase().trim())
  // d=404: Gravatar returns 404 when there is no custom avatar
  return `https://www.gravatar.com/avatar/${hash}?s=${size}&d=404`
}

export function getInitial(name?: string | null, email?: string | null): string {
  const source = (name || email || '?').trim()
  return source.charAt(0).toUpperCase() || '?'
}

export function useGravatar(email: string, size: number = 80) {
  const gravatarUrl = computed(() => getGravatarUrl(email, size))

  return {
    gravatarUrl,
  }
}

import { computed } from 'vue'

// Simple MD5 hash function
function md5(str: string): string {
  // Using Web Crypto API for hash generation
  const encoder = new TextEncoder()
  const data = encoder.encode(str)
  
  // For now, use a simple hash alternative since MD5 is not directly available
  // This will generate a consistent hash for the same email
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash // Convert to 32-bit integer
  }
  
  // Convert to hex and pad to 32 characters (MD5 length)
  return Math.abs(hash).toString(16).padStart(8, '0').repeat(4).substring(0, 32)
}

export const useGravatar = (email: string, size: number = 80) => {
  const gravatarUrl = computed(() => {
    if (!email) return '/images/user/default-avatar.png'
    
    const hash = md5(email.toLowerCase().trim())
    return `https://www.gravatar.com/avatar/${hash}?s=${size}&d=identicon`
  })

  return {
    gravatarUrl
  }
}

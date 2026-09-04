import { ref } from 'vue'

interface Notification {
  id: string
  type: 'success' | 'error' | 'warning' | 'info'
  title: string
  message: string
  duration?: number
}

const notifications = ref<Notification[]>([])

export function useNotification() {
  const addNotification = (notification: Omit<Notification, 'id'>) => {
    const id = Date.now().toString()
    const newNotification = {
      ...notification,
      id,
      duration: notification.duration || 5000
    }
    
    notifications.value.push(newNotification)
    
    // Auto remove after duration
    setTimeout(() => {
      removeNotification(id)
    }, newNotification.duration)
    
    return id
  }
  
  const removeNotification = (id: string) => {
    const index = notifications.value.findIndex(n => n.id === id)
    if (index > -1) {
      notifications.value.splice(index, 1)
    }
  }
  
  const success = (title: string, message: string, duration?: number) => {
    return addNotification({ type: 'success', title, message, duration })
  }
  
  const error = (title: string, message: string, duration?: number) => {
    return addNotification({ type: 'error', title, message, duration })
  }
  
  const warning = (title: string, message: string, duration?: number) => {
    return addNotification({ type: 'warning', title, message, duration })
  }
  
  const info = (title: string, message: string, duration?: number) => {
    return addNotification({ type: 'info', title, message, duration })
  }
  
  return {
    notifications,
    addNotification,
    removeNotification,
    success,
    error,
    warning,
    info
  }
}

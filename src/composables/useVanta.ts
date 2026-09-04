import { onMounted, onUnmounted, ref } from 'vue'
import * as THREE from 'three'
import NET from 'vanta/dist/vanta.net.min'

export function useVanta(elementRef: any) {
  const vantaEffect = ref<any>(null)

  onMounted(() => {
    if (elementRef.value) {
      vantaEffect.value = NET({
        el: elementRef.value,
        THREE,
        mouseControls: true,
        touchControls: true,
        gyroControls: false,
        minHeight: 200.00,
        minWidth: 200.00,
        scale: 1.00,
        scaleMobile: 1.00,
        spacing: 20.00,
        points: 8.00,
        maxDistance: 18.00,
        color: 0xF59E0B,
        backgroundColor: 0x18181b
      })
    }
  })

  onUnmounted(() => {
    if (vantaEffect.value) {
      vantaEffect.value.destroy()
    }
  })

  return { vantaEffect }
}

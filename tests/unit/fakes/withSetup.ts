// Roda um composable dentro de um componente de verdade (renderizador sem DOM),
// para que onMounted/onBeforeUnmount disparem. unmount() desmonta o componente.
import { createRenderer, h } from 'vue'

const noop = () => {}
const renderer = createRenderer<object, object>({
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  insert: noop,
  remove: noop,
  patchProp: noop,
  setText: noop,
  setElementText: noop,
  parentNode: () => null,
  nextSibling: () => null,
})

export function withSetup<T>(composable: () => T): { result: T; unmount: () => void } {
  let result!: T
  const app = renderer.createApp({
    setup() {
      result = composable()
      return () => h('div')
    },
  })
  app.mount({})
  return { result, unmount: () => app.unmount() }
}

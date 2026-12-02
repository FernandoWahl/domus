// useRoute falso: uma rota reativa que o teste altera.
import { reactive } from 'vue'
export const route = reactive({
  path: '/',
  params: {} as Record<string, string>,
  query: {} as Record<string, unknown>,
})
export const useRoute = () => route
export const setRoute = (next: { path?: string; params?: Record<string, string>; query?: Record<string, unknown> }) => {
  route.path = next.path ?? route.path
  route.params = next.params ?? {}
  route.query = next.query ?? {}
}

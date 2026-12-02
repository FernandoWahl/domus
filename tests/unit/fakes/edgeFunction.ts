// callEdgeFunction falso: o teste define a resposta com setEdgeFunction.
type Impl = (name: string, body: unknown) => Promise<unknown>
export const edgeCalls: Array<[string, unknown]> = []
let impl: Impl = () => Promise.resolve({})
export const setEdgeFunction = (fn: Impl) => { impl = fn; edgeCalls.length = 0 }
export const callEdgeFunction = <T>(name: string, body: unknown): Promise<T> => {
  edgeCalls.push([name, body])
  return impl(name, body) as Promise<T>
}

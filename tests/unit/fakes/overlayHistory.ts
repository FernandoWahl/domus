// useOverlayHistory falso: o teste diz se há um modal por cima.
export let overlayAbove = false
export const setOverlayAbove = (v: boolean) => { overlayAbove = v }
export const useOverlayHistory = (_isOpen: unknown, _close: () => void) => ({ hasOverlayAbove: () => overlayAbove })

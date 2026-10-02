import { Portuguese } from "flatpickr/dist/l10n/pt.js";
import type flatpickr from "flatpickr";

export const flatpickrConfig = {
  dateFormat: "Y-m-d",
  altInput: true,
  altFormat: "d/m/Y",
  wrap: false,
  static: false,
  position: "auto" as const,
  allowInput: true,
  locale: Portuguese,
  // Por padrão o flatpickr troca o campo por um <input type="date"> nativo em
  // Android/iOS — no Android (inclusive na WebView do app) isso abre o seletor
  // antigo do sistema, sem o tema do Domus. Mantém o calendário próprio.
  disableMobile: true,
  // Em tela de toque, digitar à mão só atrapalha: o teclado abriria junto
  // com o calendário. O campo vira só-toque; no desktop segue digitável.
  onReady: [
    (_dates: Date[], _str: string, instance: flatpickr.Instance) => {
      const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
      if (touch && instance.altInput) instance.altInput.readOnly = true;
    },
  ],
};

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="PATHS[name]" />
  </svg>
</template>

<script setup lang="ts">
// Ícones do menu lateral e da busca rápida (traço, 24×24), os mesmos do
// desenho da opção G.
import type { MenuIconName } from '@/navigation/menu';

withDefaults(defineProps<{ name: MenuIconName; size?: number; strokeWidth?: number }>(), { size: 17, strokeWidth: 1.9 });

const PATHS: Record<MenuIconName, string> = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  timeline: 'M4 12h4l3-8 4 16 3-8h2',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  chat: 'M4 5h16v11H8l-4 4z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z',
  minus: 'M8 12h8M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  plus: 'M12 8v8M8 12h8M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  transfer: 'M7 7h13l-3-3M17 17H4l3 3',
  bank: 'M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18',
  card: 'M3 6h18v12H3zM3 10h18',
  layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
  pie: 'M12 3v9h9A9 9 0 1 1 12 3z',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  repeat: 'M17 2l3 3-3 3M3 11V9a4 4 0 0 1 4-4h13M7 22l-3-3 3-3M21 13v2a4 4 0 0 1-4 4H4',
  flag: 'M5 21V4h11l-2 4 2 4H5',
  up: 'M12 19V5M5 12l7-7 7 7',
  down: 'M12 5v14M19 12l-7 7-7-7',
  box: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  chef: 'M6 14h12v6H6zM6 14a4 4 0 1 1 2-7 4 4 0 0 1 8 0 4 4 0 1 1 2 7',
  cart: 'M3 4h2l2 12h11l2-8H6M9 20h.01M17 20h.01',
  tv: 'M3 6h18v12H3zM8 21h8',
  folder: 'M3 6h6l2 2h10v11H3z',
  tag: 'M3 3h8l10 10-8 8L3 11zM7 7h.01',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4',
  pin: 'M12 21s-7-6-7-11a7 7 0 1 1 14 0c0 5-7 11-7 11zM12 10h.01',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4',
};
</script>

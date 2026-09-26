<template>
  <!-- Mesmo desenho da tela de Instituições: fundo branco e o logo inteiro
       (object-contain) com respiro. object-cover cortava logos que não são
       quadrados — aparecia só um pedaço. Tamanho/arredondamento vêm do class
       de quem usa. -->
  <span class="inline-flex shrink-0 items-center justify-center overflow-hidden bg-white">
    <img :src="src" :alt="alt" class="h-[68%] w-[68%] object-contain" />
  </span>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ src: string; alt?: string }>(), { alt: '' });
</script>

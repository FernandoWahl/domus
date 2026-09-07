<template>
  <div
    class="relative w-full mx-auto py-2 transition-all duration-300"
    :class="[
      fullWidth ? 'max-w-none' : 'max-w-7xl',
      bordered ? 'border border-gray-200 dark:border-gray-800 rounded-2xl bg-gray-50/50 dark:bg-white/[0.02] px-4' : ''
    ]"
  >
    <!-- Navigation Buttons -->
    <button
      class="custom-prev-button absolute left-3 top-1/2 -translate-y-1/2 z-10 text-gray-500 hover:text-brand-600 dark:hover:text-brand-400 focus:outline-none disabled:opacity-50"
      @click="swiper?.slidePrev()"
    >
      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
        <path fill-rule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clip-rule="evenodd" />
      </svg>
    </button>

    <button
      class="custom-next-button absolute right-3 top-1/2 -translate-y-1/2 z-10 text-gray-500 hover:text-brand-600 dark:hover:text-brand-400 focus:outline-none disabled:opacity-50"
      @click="swiper?.slideNext()"
    >
      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
        <path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" />
      </svg>
    </button>

    <!-- Swiper -->
    <swiper-container
      ref="swiperRef"
      slides-per-view="auto"
      :space-between="0"
      :centered-slides="true"
      :center-insufficient-slides="true"
      :loop="false"
      :initial-slide="initialSlideIndex"
      class="w-full px-10"
      :class="{ 'max-w-5xl mx-auto': fullWidth }"
      @swiperslidechange="onSlideChange"
    >
      <swiper-slide
        v-for="(year, index) in yearsList"
        :key="year"
        class="flex items-center justify-center h-full py-2 cursor-pointer transition-all duration-300 w-auto !w-auto px-6"
        :class="{
          'scale-110 opacity-100': currentIndex === index,
          'text-brand-600 dark:text-brand-400 font-bold': isSelected(year),
          'text-gray-900 dark:text-white': !isSelected(year) && currentIndex === index,
          'text-gray-500': !isSelected(year) && currentIndex !== index
        }"
        @click="selectYear(year)"
      >
        <div class="flex flex-col items-center justify-center">
          <div
            class="h-0.5 w-6 rounded-full bg-brand-500 mb-1 transition-opacity duration-300 shrink-0"
            :class="{ 'opacity-0': !isSelected(year) }"
          ></div>

          <span class="text-sm select-none whitespace-nowrap">{{ year }}</span>

          <div
            class="h-0.5 w-6 rounded-full bg-brand-500 mt-1 transition-opacity duration-300 shrink-0"
            :class="{ 'opacity-0': !isSelected(year) }"
          ></div>
        </div>
      </swiper-slide>
    </swiper-container>

    <!-- Reset to Current Year Button -->
    <div v-if="!isCurrentYearSelected" class="absolute -bottom-6 left-1/2 transform -translate-x-1/2">
      <button
        @click="goToCurrentYear"
        class="text-xs text-brand-500 hover:text-brand-600 font-medium flex items-center gap-1 bg-white/80 dark:bg-gray-900/80 px-2 py-1 rounded-full backdrop-blur-sm shadow-sm border border-gray-100 dark:border-gray-800"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
          <path fill-rule="evenodd" d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0v-2.101a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z" clip-rule="evenodd" />
        </svg>
        Voltar para {{ currentYear }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { register } from 'swiper/element/bundle';

register();

const props = withDefaults(defineProps<{
  modelValue: number;
  fullWidth?: boolean;
  bordered?: boolean;
}>(), {
  fullWidth: false,
  bordered: false
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: number): void;
}>();

const swiperRef = ref<any>(null);
const swiper = computed(() => swiperRef.value?.swiper);
const currentIndex = ref(0);

const YEARS_BEFORE = 10;
const YEARS_AFTER = 10;

const currentYear = new Date().getFullYear();

const yearsList = computed(() => {
  const list: number[] = [];
  for (let i = -YEARS_BEFORE; i <= YEARS_AFTER; i++) {
    list.push(currentYear + i);
  }
  return list;
});

const initialSlideIndex = computed(() => {
  const index = yearsList.value.findIndex(y => y === props.modelValue);
  return index !== -1 ? index : YEARS_BEFORE;
});

onMounted(() => {
  currentIndex.value = initialSlideIndex.value;
});

const isCurrentYearSelected = computed(() => props.modelValue === currentYear);
const isSelected = (year: number) => year === props.modelValue;

const onSlideChange = (e: any) => {
  currentIndex.value = e.detail[0].activeIndex;
};

const selectYear = (year: number) => {
  emit('update:modelValue', year);
  const index = yearsList.value.findIndex(y => y === year);
  if (index !== -1 && swiper.value) {
    swiper.value.slideTo(index);
  }
};

const goToCurrentYear = () => {
  const index = yearsList.value.findIndex(y => y === currentYear);
  if (index !== -1 && swiper.value) {
    swiper.value.slideTo(index);
  }
};

watch(() => props.modelValue, (newVal) => {
  const currentSelected = yearsList.value[currentIndex.value];
  if (currentSelected !== newVal) {
    const index = yearsList.value.findIndex(y => y === newVal);
    if (index !== -1 && swiper.value) {
      swiper.value.slideTo(index);
    }
  }
});
</script>

<style scoped>
.swiper-slide {
  transition: all 0.3s ease;
  opacity: 0.4;
  transform: scale(0.8);
}

.swiper-slide-active {
  opacity: 1;
  transform: scale(1);
}
</style>

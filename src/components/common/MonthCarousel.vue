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
      <svg
        xmlns="http://www.w3.org/2000/svg"
        class="h-5 w-5"
        viewBox="0 0 20 20"
        fill="currentColor"
      >
        <path
          fill-rule="evenodd"
          d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z"
          clip-rule="evenodd"
        />
      </svg>
    </button>

    <button
      class="custom-next-button absolute right-3 top-1/2 -translate-y-1/2 z-10 text-gray-500 hover:text-brand-600 dark:hover:text-brand-400 focus:outline-none disabled:opacity-50"
      @click="swiper?.slideNext()"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        class="h-5 w-5"
        viewBox="0 0 20 20"
        fill="currentColor"
      >
        <path
          fill-rule="evenodd"
          d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z"
          clip-rule="evenodd"
        />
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
        v-for="(monthDate, index) in monthsList"
        :key="monthDate.getTime()"
        class="flex items-center justify-center h-full py-2 cursor-pointer transition-all duration-300 w-auto !w-auto px-6"
        :class="{
          'scale-110 opacity-100': currentIndex === index,
          'scale-90 opacity-50': currentIndex !== index,
          'text-brand-600 dark:text-brand-400 font-bold': isSelected(monthDate),
          'text-gray-900 dark:text-white': !isSelected(monthDate) && currentIndex === index,
          'text-gray-500': !isSelected(monthDate) && currentIndex !== index
        }"
        @click="selectDate(monthDate)"
      >
        <div class="flex flex-col items-center justify-center">
          <!-- Top Line for Symmetry -->
          <div 
            class="h-0.5 w-6 rounded-full bg-brand-500 mb-1 transition-opacity duration-300 shrink-0"
            :class="{ 'opacity-0': !isSelected(monthDate) }"
          ></div>
          
          <span class="text-sm select-none whitespace-nowrap">
            {{ formatDate(monthDate) }}
          </span>
          <div 
            class="h-0.5 w-6 rounded-full bg-brand-500 mt-1 transition-opacity duration-300 shrink-0"
            :class="{ 'opacity-0': !isSelected(monthDate) }"
          ></div>
        </div>
      </swiper-slide>
    </swiper-container>

    <!-- Reset to Current Month Button -->
    <div 
      v-if="!isCurrentMonthSelected"
      class="absolute -bottom-6 left-1/2 transform -translate-x-1/2"
    >
      <button
        @click="goToCurrentMonth"
        class="text-xs text-brand-500 hover:text-brand-600 font-medium flex items-center gap-1 bg-white/80 dark:bg-gray-900/80 px-2 py-1 rounded-full backdrop-blur-sm shadow-sm border border-gray-100 dark:border-gray-800"
      >
        <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
          <path fill-rule="evenodd" d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0v-2.101a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z" clip-rule="evenodd" />
        </svg>
        Voltar para {{ currentMonthName }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { register } from 'swiper/element/bundle';

// Register Swiper custom elements
register();

const props = withDefaults(defineProps<{
  modelValue: Date;
  fullWidth?: boolean;
  bordered?: boolean;
}>(), {
  fullWidth: false,
  bordered: false
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: Date): void;
}>();

const swiperRef = ref<any>(null);
const swiper = computed(() => swiperRef.value?.swiper);
const currentIndex = ref(0);

// Configuration
const MONTHS_BEFORE = 60; // 5 years back
const MONTHS_AFTER = 60;  // 5 years forward


// Generate list of months
const monthsList = computed(() => {
  const centerDate = new Date(); // Today
  centerDate.setDate(1); // Normalize to first of month
  const list = [];
  
  for (let i = -MONTHS_BEFORE; i <= MONTHS_AFTER; i++) {
    const d = new Date(centerDate);
    d.setMonth(centerDate.getMonth() + i);
    list.push(d);
  }
  return list;
});

// Initial slide is the one corresponding to 'today' (which is at index MONTHS_BEFORE)
// But we need to find the index corresponding to props.modelValue if it's passed
const initialSlideIndex = computed(() => {
  const targetDate = new Date(props.modelValue);
  targetDate.setDate(1);
  targetDate.setHours(0,0,0,0);
  
  const index = monthsList.value.findIndex(d => {
    return d.getMonth() === targetDate.getMonth() && 
           d.getFullYear() === targetDate.getFullYear();
  });
  
  return index !== -1 ? index : MONTHS_BEFORE;
});

// Update current index when mounted to sync with initial slide
onMounted(() => {
  currentIndex.value = initialSlideIndex.value;
});

// Format date based on requirements
const formatDate = (date: Date) => {
  const today = new Date();
  const isCurrentYear = date.getFullYear() === today.getFullYear();
  
  const monthName = date.toLocaleString('pt-BR', { month: 'long' });
  const capitalizedMonth = monthName.charAt(0).toUpperCase() + monthName.slice(1);
  
  if (isCurrentYear) {
    return capitalizedMonth;
  } else {
    // For other years: Month/Year (e.g. jan./2024 -> actually user asked for Month/Year)
    // Let's use short month for compact view alongside year: "Jan/2024" or "Janeiro 2024"?
    // User request: "mes/ano". Let's try "Jan/2024" which is standard short.
    // Or "Janeiro/2024". The prompt said "mes/ano". 
    // Let's stick to "jan./2024" style or "Jan/2024".
    // Vue's standard date format usually gives "janeiro", let's use short month to fit carrousel.
    const shortMonth = date.toLocaleString('pt-BR', { month: 'short' });
    // remove . if present and capitalize
    const cleanMonth = shortMonth.replace('.', '').charAt(0).toUpperCase() + shortMonth.replace('.', '').slice(1);
    return `${cleanMonth}/${date.getFullYear()}`;
  }
};

const currentMonthName = computed(() => {
    const today = new Date();
    return today.toLocaleString('pt-BR', { month: 'long' });
});

const isCurrentMonthSelected = computed(() => {
    // Check if the SELECTED month (modelValue) is Today
    const selected = new Date(props.modelValue);
    const today = new Date();
    return selected.getMonth() === today.getMonth() && 
           selected.getFullYear() === today.getFullYear();
});

const isSelected = (date: Date) => {
  const model = new Date(props.modelValue);
  return date.getMonth() === model.getMonth() && 
         date.getFullYear() === model.getFullYear();
};

const onSlideChange = (e: any) => {
  const swiperInstance = e.detail[0];
  const activeIndex = swiperInstance.activeIndex;
  currentIndex.value = activeIndex;
  // No longer emits update:modelValue here
};

const selectDate = (date: Date) => {
  emit('update:modelValue', date);
  
  // Also slide to this date if it's not centered (optional, but good UX)
  const index = monthsList.value.findIndex(d => d.getTime() === date.getTime());
  if (index !== -1 && swiper.value) {
    swiper.value.slideTo(index);
  }
};

const goToCurrentMonth = () => {
    // Find index of current month (today)
    const today = new Date();
    const index = monthsList.value.findIndex(d => 
        d.getMonth() === today.getMonth() && 
        d.getFullYear() === today.getFullYear()
    );
    
    if (index !== -1 && swiper.value) {
        swiper.value.slideTo(index);
    }
};

// Watch prop change to update slide if changed externally
watch(() => props.modelValue, (newVal) => {
    const targetDate = new Date(newVal); 
    const currentSelected = monthsList.value[currentIndex.value];
    
    // If current selected in swiper is different from new prop, slide to it
    if (currentSelected && (
        currentSelected.getMonth() !== targetDate.getMonth() ||
        currentSelected.getFullYear() !== targetDate.getFullYear()
    )) {
        const index = monthsList.value.findIndex(d => 
            d.getMonth() === targetDate.getMonth() && 
            d.getFullYear() === targetDate.getFullYear()
        );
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

<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { cn } from '@/lib/utils';

const props = defineProps<{
  title?: string;
  description?: string;
  class?: HTMLAttributes['class'];
}>();
</script>

<template>
  <div :class="cn('', props.class)">
    <div v-if="title" class="mb-4 text-start">
      <h3 class="text-base font-semibold text-text-primary">{{ title }}</h3>
      <p v-if="description" class="text-[13px] leading-relaxed text-text-secondary mt-1">
        {{ description }}
      </p>
    </div>
    <div class="workspace-surface px-4 sm:px-5 divide-y divide-separator/70">
      <slot />
    </div>
  </div>
</template>

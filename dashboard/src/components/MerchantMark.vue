<script setup lang="ts">
import { computed } from 'vue';
import { brandMark, merchantInitial, merchantTone } from '@shared/brand-marks';
import { normalizeMerchant } from '@/lib/merchant';

const props = defineProps<{ description: string }>();
// Identity is derived only from the merchant, so category edits never change its mark.
const identity = computed(() => {
  const name = normalizeMerchant(props.description).toLocaleLowerCase();
  return { brand: brandMark(name), tone: merchantTone(name), letter: merchantInitial(name) };
});
</script>

<template>
  <span
    v-if="identity.brand"
    class="merchant-mark"
    :style="{ background: identity.brand.color, color: identity.brand.glyph }"
    aria-hidden="true"
  >
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
      <path :d="identity.brand.path" />
    </svg>
  </span>
  <span v-else class="merchant-mark" :class="`merchant-mark--${identity.tone}`" aria-hidden="true">
    <span class="text-[13px] font-semibold">{{ identity.letter }}</span>
  </span>
</template>

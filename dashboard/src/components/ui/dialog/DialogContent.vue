<script setup lang="ts">
import type { DialogContentEmits, DialogContentProps } from 'reka-ui';
import type { HTMLAttributes } from 'vue';
import { reactiveOmit } from '@vueuse/core';
import { X } from 'lucide-vue-next';
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  useForwardPropsEmits,
} from 'reka-ui';
import { cn } from '@/lib/utils';
import { language } from '@/lib/language';

defineOptions({ inheritAttrs: false });

const props = defineProps<DialogContentProps & { class?: HTMLAttributes['class'] }>();
const emits = defineEmits<DialogContentEmits>();

const delegatedProps = reactiveOmit(props, 'class');

const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <DialogPortal>
    <DialogOverlay class="dialog-scrim fixed inset-0 z-50 bg-black/35" />
    <DialogContent
      v-bind="{ ...forwarded, ...$attrs }"
      :class="
        cn(
          'dialog-panel fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 bg-popover p-6 rounded-2xl border border-separator',
          props.class,
        )
      "
    >
      <slot />

      <DialogClose
        class="absolute end-3 top-3 flex size-9 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-bg-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus:ring-ring/30 disabled:pointer-events-none"
      >
        <X class="w-4 h-4" />
        <span class="sr-only">{{ language === 'he' ? 'סגירה' : 'Close' }}</span>
      </DialogClose>
    </DialogContent>
  </DialogPortal>
</template>

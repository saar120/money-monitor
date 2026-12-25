<script setup lang="ts">
import { computed, type Component } from 'vue';
import {
  ArrowLeftRight,
  Car,
  Clapperboard,
  Coffee,
  Dumbbell,
  Fuel,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Landmark,
  PawPrint,
  Percent,
  PiggyBank,
  Plane,
  Receipt,
  Repeat,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Sofa,
  SquareParking,
  TramFront,
  Utensils,
  Wallet,
  Wrench,
  Zap,
} from 'lucide-vue-next';
import { merchantInitial } from '@shared/brand-marks';
import { categoryGlyphColor, categoryIcon, type CategoryIcon } from '@shared/category-icons';

const props = defineProps<{ name: string; color?: string | null }>();
const icons: Record<CategoryIcon, Component> = {
  bag: ShoppingBag,
  bank: Landmark,
  bolt: Zap,
  cafe: Coffee,
  car: Car,
  cart: ShoppingCart,
  clothing: Shirt,
  dining: Utensils,
  education: GraduationCap,
  fitness: Dumbbell,
  fuel: Fuel,
  gift: Gift,
  health: HeartPulse,
  home: House,
  parking: SquareParking,
  percent: Percent,
  pet: PawPrint,
  plane: Plane,
  receipt: Receipt,
  repeat: Repeat,
  savings: PiggyBank,
  shield: ShieldCheck,
  sofa: Sofa,
  ticket: Clapperboard,
  tools: Wrench,
  transfer: ArrowLeftRight,
  transit: TramFront,
  wallet: Wallet,
};
const icon = computed(() => categoryIcon(props.name));
const background = computed(() => props.color ?? 'var(--accent)');
</script>

<template>
  <span
    class="merchant-mark"
    :style="{ background, color: categoryGlyphColor(background) }"
    aria-hidden="true"
  >
    <component :is="icons[icon]" v-if="icon" :size="16" :stroke-width="2" />
    <span v-else class="text-[13px] font-semibold">{{ merchantInitial(name) }}</span>
  </span>
</template>

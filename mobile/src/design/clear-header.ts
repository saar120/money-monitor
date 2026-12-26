import type { ComponentProps } from 'react';
import type { Stack } from 'expo-router';

type Options = Exclude<
  NonNullable<ComponentProps<typeof Stack.Screen>['options']>,
  (...args: never[]) => unknown
>;

/** A native header that lets the page's light through; rows fade out under it. */
export const CLEAR_HEADER: Options = {
  headerTransparent: true,
  headerStyle: { backgroundColor: 'transparent' },
  // The colour used while the page is at its top; without it the layout's own colour shows.
  headerLargeStyle: { backgroundColor: 'transparent' },
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'minimal',
  scrollEdgeEffects: { top: 'soft' },
};

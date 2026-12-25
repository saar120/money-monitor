import { StyleSheet, useColorScheme } from 'react-native';
import { phoneColors, type ColorName, type Theme } from '../../src/shared/design/tokens.ts';

function buildPalette(scheme: Theme) {
  const tokens = phoneColors[scheme];
  const isDark = scheme === 'dark';
  return {
    ...tokens,
    background: tokens.canvas,
    surface: tokens.raised,
    surfaceSoft: tokens.fill,
    text: tokens.ink,
    secondary: tokens.muted,
    tertiary: tokens.faint,
    separator: tokens.line,
    accentSoft: isDark ? 'rgba(76, 148, 255, 0.18)' : 'rgba(0, 98, 234, 0.1)',
    positiveSoft: isDark ? 'rgba(70, 207, 135, 0.16)' : 'rgba(10, 115, 65, 0.11)',
    danger: tokens.critical,
    dangerSoft: isDark ? 'rgba(255, 123, 114, 0.16)' : 'rgba(196, 43, 39, 0.11)',
    warningSoft: isDark ? 'rgba(245, 168, 60, 0.16)' : 'rgba(152, 80, 0, 0.12)',
    blue: tokens.accent,
    blueSoft: isDark ? 'rgba(76, 148, 255, 0.18)' : 'rgba(0, 98, 234, 0.1)',
    chart: tokens.ink,
    chartComparison: tokens.ghost,
    chartRaised: tokens.ink,
    chartSecondary: tokens.faint,
    glass: isDark ? 'rgba(60, 61, 68, 0.46)' : 'rgba(255, 255, 255, 0.62)',
    glassBorder: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(14, 15, 18, 0.08)',
    glassHighlight: isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.72)',
    glassShadow: isDark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(14, 15, 18, 0.14)',
    tabBar: isDark ? 'rgba(23, 24, 27, 0.88)' : 'rgba(255, 255, 255, 0.86)',
  } as const;
}

const light = buildPalette('light');
const dark = buildPalette('dark');

export type AppColors = Record<keyof typeof light, string> & Record<ColorName, string>;

export function useAppColors(): AppColors {
  return useColorScheme() === 'dark' ? dark : light;
}

export function chartColors(isDark: boolean) {
  return isDark
    ? {
        primary: dark.chart,
        previous: dark.chartComparison,
        fill: dark.fill,
        grid: dark.separator,
      }
    : {
        primary: light.chart,
        previous: light.chartComparison,
        fill: light.fill,
        grid: light.separator,
      };
}

/** Shared by every screen: one large figure, quiet labels, and one raised object surface. */
export const layout = StyleSheet.create({
  figureLabel: { fontSize: 16, lineHeight: 21, fontWeight: '500' },
  figure: {
    marginTop: 2,
    fontSize: 44,
    lineHeight: 50,
    fontWeight: '700',
    letterSpacing: -1.4,
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: {
    marginTop: 36,
    marginBottom: 8,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  surface: { borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  track: { marginTop: 6, height: 4, borderRadius: 2, overflow: 'hidden' },
});

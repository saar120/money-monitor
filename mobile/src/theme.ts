import { useColorScheme } from 'react-native';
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
    glass: isDark ? 'rgba(60, 61, 68, 0.46)' : 'rgba(255, 255, 255, 0.62)',
    glassBorder: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(14, 15, 18, 0.08)',
    glassHighlight: isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.72)',
    glassShadow: isDark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(14, 15, 18, 0.14)',
  } as const;
}

const light = buildPalette('light');
const dark = buildPalette('dark');

export type AppColors = Record<keyof typeof light, string> & Record<ColorName, string>;

export function useAppColors(): AppColors {
  return useColorScheme() === 'dark' ? dark : light;
}

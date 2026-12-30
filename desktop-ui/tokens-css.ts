import type { Plugin } from 'vite';
import {
  colors,
  duration,
  easing,
  tones,
  type Theme,
  type ToneStep,
} from '../src/shared/design/tokens.ts';

const id = 'virtual:tokens.css';

/** Serves the shared design tokens as CSS variables, so both apps read one file. */
export function tokensCss(): Plugin {
  return {
    name: 'tokens-css',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load: (source) => (source === `\0${id}` ? css() : undefined),
  };
}

function css(): string {
  const shared = [
    ...Object.entries(duration).map(([name, value]) => `--duration-${name}:${String(value)}ms`),
    ...Object.entries(easing).map(
      ([name, value]) => `--curve-${kebab(name)}:cubic-bezier(${value.join(',')})`,
    ),
  ];
  return [
    `:root{color-scheme:light;${[...shared, ...variables('light')].join(';')}}`,
    `[data-theme=dark]{color-scheme:dark;${variables('dark').join(';')}}`,
  ].join('\n');
}

function variables(theme: Theme): string[] {
  return [
    ...Object.entries(colors[theme]).map(([name, value]) => `--${kebab(name)}:${value}`),
    // Read inside an element that sets `--k`, the stored colour of a category or merchant.
    ...Object.entries<ToneStep>(tones[theme]).map(
      ([name, [lightness, chroma]]) =>
        `--${kebab(name)}-l:${String(lightness)};--${kebab(name)}-c:${String(chroma)}`,
    ),
  ];
}

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/**
 * The look both apps share. The desktop gets these as CSS variables (`--canvas`), the iPhone app
 * imports them. `docs/design-language.md` says when to use which.
 */

export type Theme = 'light' | 'dark';

const light = {
  /** The window around the page: sidebar and title bar. */
  frame: '#ebecef',
  /** The page. */
  canvas: '#ffffff',
  /** Things that lie on the page or float over it: cards, menus, dialogs. */
  raised: '#ffffff',
  /** Quiet surfaces: fields, segmented controls, strips. */
  fill: 'rgba(14, 15, 18, 0.055)',
  hover: 'rgba(14, 15, 18, 0.04)',
  press: 'rgba(14, 15, 18, 0.08)',
  selected: 'rgba(14, 15, 18, 0.065)',
  line: 'rgba(14, 15, 18, 0.09)',
  /** Text and the primary button. */
  ink: '#0e0f12',
  onInk: '#ffffff',
  /** Second and third level of text. Both pass WCAG AA on every surface above. */
  muted: '#50525b',
  faint: '#62646e',
  /** Decimals of a big amount, disabled text, chart comparison. Never small text that matters. */
  ghost: '#8d8f99',
  /** Follows the system's accent on the desktop: focus, text selection, switches, checkboxes. */
  accent: '#0062ea',
  onAccent: '#ffffff',
  positive: '#0a7341',
  warning: '#985000',
  critical: '#c42b27',
};

export type ColorName = keyof typeof light;

const dark: Record<ColorName, string> = {
  frame: '#050506',
  canvas: '#101114',
  raised: '#1a1b1f',
  fill: 'rgba(255, 255, 255, 0.07)',
  hover: 'rgba(255, 255, 255, 0.045)',
  press: 'rgba(255, 255, 255, 0.1)',
  selected: 'rgba(255, 255, 255, 0.09)',
  line: 'rgba(255, 255, 255, 0.09)',
  ink: '#f4f5f7',
  onInk: '#101114',
  muted: '#b0b2bb',
  faint: '#979aa5',
  ghost: '#72747f',
  accent: '#4c94ff',
  onAccent: '#08090b',
  positive: '#46cf87',
  warning: '#f5a83c',
  critical: '#ff7b72',
};

export const colors: Record<Theme, Record<ColorName, string>> = { light, dark };

/** On an OLED screen the page is black and cards lift off it. */
export const phoneColors: typeof colors = {
  light,
  dark: { ...dark, frame: '#000000', canvas: '#000000', raised: '#17181b' },
};

/** `[lightness, highest chroma]` in OKLCH. The hue comes from the category or merchant. */
export type ToneStep = readonly [lightness: number, chroma: number];

/** How any stored colour turns into a tile or a page's light, with text that stays readable. */
export const tones = {
  light: {
    tileFrom: [0.93, 0.065],
    tileTo: [0.85, 0.125],
    tileInk: [0.3, 0.1],
    auraStart: [0.84, 0.11],
    auraEnd: [0.89, 0.07],
  },
  dark: {
    tileFrom: [0.53, 0.15],
    tileTo: [0.37, 0.12],
    tileInk: [1, 0],
    auraStart: [0.5, 0.17],
    auraEnd: [0.44, 0.13],
  },
} as const satisfies Record<Theme, Record<string, ToneStep>>;

export type ToneName = keyof (typeof tones)[Theme];

/** What the colour picker offers, and what a new category starts with. */
export const categoryPalette = [
  '#22b573',
  '#14b8a6',
  '#19b5d8',
  '#4f7cff',
  '#6d5ef5',
  '#a45cf0',
  '#ff8fc4',
  '#f2528d',
  '#e5484d',
  '#ff7a45',
  '#f5b301',
  '#8a9099',
] as const;

/** Milliseconds. Leaving is faster than arriving, and the keyboard never waits for any of them. */
export const duration = {
  press: 90,
  exit: 110,
  enter: 160,
  panel: 220,
  roll: 420,
} as const;

/** Cubic béziers. `out` for what appears, `inOut` for what moves from one place to another. */
export const easing = {
  out: [0.22, 1, 0.36, 1],
  inOut: [0.6, 0, 0.2, 1],
} as const;

/** `pop` for stickers and checks, `settle` for panels and digits. */
export const spring = {
  pop: { stiffness: 520, damping: 26, mass: 1 },
  settle: { stiffness: 380, damping: 36, mass: 1 },
} as const;

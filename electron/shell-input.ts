import { z } from 'zod';
import type {
  AppCommand,
  ContextMenuItem,
  DesktopNotification,
  LanguageChoice,
  ThemeChoice,
} from '../dist/shared/desktop-bridge.js';

/** The Record makes a missing or misspelled command a type error. */
const COMMANDS: Record<AppCommand, true> = {
  settings: true,
  back: true,
  forward: true,
  find: true,
  'sync-accounts': true,
  'go:home': true,
  'go:activity': true,
  'go:explore': true,
  'go:advisor': true,
  'go:review': true,
  'go:budgets': true,
  'go:subscriptions': true,
  'go:net-worth': true,
  'go:accounts': true,
};

export const themeChoice: z.ZodType<ThemeChoice> = z.enum(['system', 'light', 'dark']);
export const languageChoice: z.ZodType<LanguageChoice> = z.enum(['system', 'en', 'he']);

const appCommand = z.custom<AppCommand>(
  (value) => typeof value === 'string' && Object.hasOwn(COMMANDS, value),
  'Unknown command',
);

const menuItem: z.ZodType<ContextMenuItem> = z.union([
  z.strictObject({ type: z.literal('separator') }),
  z.strictObject({
    type: z.literal('item').optional(),
    id: z.string().min(1).max(200),
    label: z.string().min(1).max(200),
    enabled: z.boolean().optional(),
    checked: z.boolean().optional(),
  }),
]);

export const contextMenuRequest = z.strictObject({
  items: z.array(menuItem).min(1).max(100),
  position: z.strictObject({ x: z.number(), y: z.number() }).optional(),
});

export const desktopNotification: z.ZodType<DesktopNotification> = z.strictObject({
  title: z.string().min(1).max(200),
  body: z.string().max(1000),
  command: appCommand.optional(),
});

/** The preferences the shell needs before the backend, which owns config.json, is loaded. */
export function parsePreferences(json: string): { theme: ThemeChoice; language: LanguageChoice } {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    raw = {};
  }
  const { APP_THEME, APP_LANGUAGE } = (raw ?? {}) as Record<string, unknown>;
  return {
    theme: themeChoice.catch('system').parse(APP_THEME),
    language: languageChoice.catch('system').parse(APP_LANGUAGE),
  };
}

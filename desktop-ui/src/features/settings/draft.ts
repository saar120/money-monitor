import type { SettingsUpdateInput } from '@/api/settings';
export function changedFields(
  saved: SettingsUpdateInput,
  previous: SettingsUpdateInput,
  changes: SettingsUpdateInput,
): SettingsUpdateInput {
  return Object.fromEntries(
    Object.entries({ ...previous, ...changes }).filter(
      ([key, value]) => String(value) !== String(saved[key] ?? ''),
    ),
  );
}

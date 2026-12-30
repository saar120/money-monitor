import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { updateQueries, checkForUpdates, installUpdate, setAutoUpdateEnabled } from '@/api/desktop';
import { http } from '@/api/http';
import { bridge } from '@/platform/bridge';
import { setThemeChoice, useThemeChoice } from '@/platform/theme';
import { setLanguageChoice, useLanguageChoice } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { GroupedRows, GroupRow } from '@/ui/GroupedRows';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';
import { Failure, Pick, Toggle, type Form } from './controls';
import { texts } from './texts';
export function General({ form }: { form: Form }) {
  const t = useText(texts);
  const language = useLanguageChoice();
  const theme = useThemeChoice();
  // A failed save keeps the choice: a reload aborts the request, and undoing it then would
  // lose what was just chosen.
  const lang = useMutation({
    meta: { showsOwnError: true, changes: ['settings'] },
    mutationFn: async (choice: typeof language) => {
      if (bridge) return bridge.setLanguage(choice);
      setLanguageChoice(choice);
      if (form.saved.isElectron) await http.post('/settings', { APP_LANGUAGE: choice });
    },
  });
  const appearance = useMutation({
    meta: { showsOwnError: true, changes: ['settings'] },
    mutationFn: async (choice: typeof theme) => {
      if (bridge) return bridge.setTheme(choice);
      setThemeChoice(choice);
      if (form.saved.isElectron) await http.post('/settings', { APP_THEME: choice });
    },
  });
  return (
    <>
      <GroupedRows>
        <fieldset disabled={lang.isPending}>
          <Pick
            id="language"
            label={t.language}
            value={language}
            options={[
              ['system', t.system],
              ['en', 'English'],
              ['he', 'עברית'],
            ]}
            onChange={(choice) => {
              if (choice === 'en' || choice === 'he' || choice === 'system') lang.mutate(choice);
            }}
          />
          {lang.isError && <Failure />}
        </fieldset>
        <fieldset disabled={appearance.isPending}>
          <Pick
            id="theme"
            label={t.theme}
            value={theme}
            options={[
              ['system', t.system],
              ['light', t.light],
              ['dark', t.dark],
            ]}
            onChange={(choice) => {
              if (choice === 'light' || choice === 'dark' || choice === 'system')
                appearance.mutate(choice);
            }}
          />
          {appearance.isError && <Failure />}
        </fieldset>
      </GroupedRows>
      {bridge?.supportsUpdates && (
        <Section loading={<div className="h-36 animate-pulse rounded-card bg-fill" />}>
          <Updates />
        </Section>
      )}
    </>
  );
}
function Updates() {
  const t = useText(texts);
  const { data: state } = useSuspenseQuery(updateQueries.state());
  const { data: auto } = useSuspenseQuery(updateQueries.autoUpdateEnabled());
  const meta = { showsOwnError: true };
  const check = useMutation({ ...checkForUpdates, meta });
  const install = useMutation({ ...installUpdate, meta });
  const toggle = useMutation({
    ...setAutoUpdateEnabled,
    meta: { ...meta, ...setAutoUpdateEnabled.meta },
  });
  if (!bridge || !state)
    return (
      <GroupedRows title={t.updates}>
        <GroupRow label={t.desktop} />
      </GroupedRows>
    );
  const version = 'version' in state ? state.version : undefined;
  const percent = state.status === 'downloading' ? Math.round(state.percent) : undefined;
  return (
    <GroupedRows title={t.updates}>
      <GroupRow
        label="Money Monitor"
        trailing={<span id="installed">v{bridge.getAppVersion()}</span>}
      />
      <Toggle
        id="auto"
        label={t.auto}
        checked={Boolean(auto)}
        disabled={toggle.isPending}
        onChange={(on) => toggle.mutate(on)}
      />
      {(toggle.isError || toggle.data?.success === false) && <Failure />}
      <GroupRow
        label={
          <span
            id="update"
            data-state={check.isError ? 'error' : state.status}
            data-version={version}
            data-percent={percent}
          >
            {t[state.status]} {version && `v${version}`} {percent !== undefined && `${percent}%`}
          </span>
        }
        description={
          state.status === 'error'
            ? state.error
            : state.status === 'ready'
              ? state.warning
              : undefined
        }
        trailing={
          state.status === 'ready' ? (
            <Button id="install" busy={install.isPending} onClick={() => install.mutate()}>
              {t.install}
            </Button>
          ) : (
            <Button
              id="check"
              busy={check.isPending || state.status === 'checking'}
              disabled={state.status === 'unavailable' || state.status === 'downloading'}
              onClick={() => check.mutate()}
            >
              {t.check}
            </Button>
          )
        }
      />
      {(check.isError || install.isError) && <Failure />}
    </GroupedRows>
  );
}

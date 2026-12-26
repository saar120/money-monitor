import { changedFields } from './draft';
import { useSuspenseQuery, useMutation } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { settingsQuery, type SettingsUpdateInput } from '@/api/settings';
import { http } from '@/api/http';
import { useText } from '@/i18n/text';
import { Page } from '@/ui/Page';
import { Section } from '@/ui/Section';
import { InkBar, InkBarButton } from '@/ui/InkBar';
import { LeaveGuard } from '@/ui/LeaveGuard';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { sections } from './search';
import { texts } from './texts';
import { General } from './General';
import { Household } from './Household';
import { Advisor } from './Advisor';
import { Syncing } from './Syncing';
import { IPhone } from './IPhone';
import { Telegram } from './Telegram';
import { Data } from './Data';
import type { Form } from './controls';
const route = getRouteApi('/settings');
const pages = {
  general: General,
  household: Household,
  advisor: Advisor,
  syncing: Syncing,
  iphone: IPhone,
  telegram: Telegram,
  data: Data,
};
function Loading() {
  return (
    <div className="grid animate-pulse gap-4">
      <div className="h-24 rounded-card bg-fill" />
      <div className="h-36 rounded-card bg-fill" />
    </div>
  );
}
export function SettingsPage() {
  const t = useText(texts);
  return (
    <Page title={t.title}>
      <div id="settings">
        <Section
          loading={
            <div className="grid grid-cols-[180px_1fr] gap-6">
              <Loading />
              <Loading />
            </div>
          }
        >
          <Content />
        </Section>
      </div>
    </Page>
  );
}
function Content() {
  const { data: saved } = useSuspenseQuery(settingsQuery);
  const t = useText(texts);
  const { section = 'general' } = route.useSearch();
  const [draft, setDraft] = useState<SettingsUpdateInput>({});
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState('');
  const dirty = Object.keys(draft).length > 0;
  const save = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      await http.post('/settings', draft);
    },
    meta: { changes: ['settings'], showsOwnError: true },
    onSuccess: () => {
      setNotice(
        'SCRAPE_CRON' in draft ||
          'SCRAPE_TIMEZONE' in draft ||
          Object.keys(draft).some((key) => key.startsWith('TELEGRAM_'))
          ? t.restart
          : t.saved,
      );
      setDraft({});
    },
  });
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const form: Form = {
    error: save.error?.message,
    saved,
    draft,
    value: (key) => String(draft[key] ?? saved.settings[key] ?? ''),
    change: (changes) => {
      save.reset();
      setNotice('');
      setDraft((previous) => changedFields(saved.settings, previous, changes));
    },
  };
  const valid = ['AI_MAX_TURNS', 'SCRAPE_TIMEOUT', 'SCRAPE_START_DATE_MONTHS_BACK'].every(
    (key) =>
      !(key in draft) ||
      (Number.isInteger(Number(draft[key])) &&
        Number(draft[key]) >= 1 &&
        (key !== 'AI_MAX_TURNS' || Number(draft[key]) <= 20)),
  );
  function submit() {
    if (!dirty || save.isPending || !valid || confirm) return;
    if (draft.CREDENTIALS_MASTER_KEY) setConfirm(true);
    else save.mutate();
  }
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        submit();
      }
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  });
  const available = sections.filter(
    (key) => saved.isElectron || ['general', 'household', 'data'].includes(key),
  );
  const active = available.includes(section) ? section : 'general';
  const Current = pages[active];
  return (
    <div className="mx-auto grid max-w-[852px] grid-cols-[180px_minmax(0,640px)] items-start gap-8 pb-24">
      <nav className="sticky top-2 grid gap-1">
        {available.map((key) => (
          <Link
            key={key}
            data-section={key}
            to="/settings"
            search={{ section: key }}
            replace
            aria-current={active === key ? 'page' : undefined}
            className={`rounded-control px-3 py-2 text-body font-medium hover:bg-hover ${active === key ? 'bg-press' : ''}`}
          >
            {t[key]}
          </Link>
        ))}
      </nav>
      <div className="grid min-w-0 gap-4">
        <h2 className="text-body font-semibold">{t[active]}</h2>
        {!saved.isElectron && <p>{t.env}</p>}
        <Section shows={active} loading={<Loading />}>
          <div key={active} inert={save.isPending} className="grid min-w-0 gap-5">
            <Current form={form} />
          </div>
        </Section>
        {notice && (
          <p id="settings-saved" role="status">
            {notice}
          </p>
        )}
      </div>
      <LeaveGuard
        dirty={dirty}
        beforeUnload
        title={t.leave}
        consequence={t.loss}
        confirmLabel={t.discard}
      />
      <InkBar open={dirty} label={save.isError ? <span role="alert">{t.failed}</span> : t.dirty}>
        <InkBarButton
          disabled={save.isPending}
          onClick={() => {
            setDraft({});
            save.reset();
          }}
        >
          {t.discard}
        </InkBarButton>
        <InkBarButton
          id="save-settings"
          variant="primary"
          disabled={save.isPending || !valid}
          onClick={submit}
        >
          {t.save}
        </InkBarButton>
      </InkBar>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t.master}
        consequence={t.warning}
        confirmLabel={t.save}
        onConfirm={() => {
          setConfirm(false);
          save.mutate();
        }}
      />
    </div>
  );
}

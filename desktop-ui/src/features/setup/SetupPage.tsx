import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Check, Info } from 'lucide-react';
import { useRef, useState } from 'react';
import { toggleDemoMode } from '@/api/demo';
import { queryClient } from '@/api/query-client';
import { settingsQuery, updateSettings } from '@/api/settings';
import { InstitutionMark } from '@/domain/InstitutionMark';
import { institutionColor } from '@/domain/institution-color';
import { setLanguageChoice, useLanguageChoice } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { setThemeChoice, useThemeChoice } from '@/platform/theme';
import { Button } from '@/ui/Button';
import { MarkFan } from '@/ui/Mark';
import { PageLight } from '@/ui/PageLight';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { setupTexts } from './texts';

export function SetupPage() {
  const t = useText(setupTexts);
  const navigate = useNavigate();
  const theme = useThemeChoice();
  const language = useLanguageChoice();
  const [step, setStep] = useState(1);
  const saving = useRef(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const content = useRef<HTMLDivElement>(null);
  const save = useMutation({
    ...updateSettings,
    meta: { ...updateSettings.meta, showsOwnError: true },
  });
  const demo = useMutation({
    ...toggleDemoMode,
    meta: { ...toggleDemoMode.meta, showsOwnError: true },
  });
  function move(next: number) {
    setFailed(false);
    setStep(next);
    content.current?.focus();
  }
  async function finish(destination: 'add' | 'later' | 'sample') {
    if (saving.current) return;
    saving.current = true;
    setBusy(destination);
    setFailed(false);
    try {
      const current = await queryClient.query({ ...settingsQuery, staleTime: 0 });
      if (current.needsSetup)
        await save.mutateAsync({
          ONBOARDING_COMPLETED: 'true',
          APP_LANGUAGE: language,
          APP_THEME: theme,
        });
      if (destination === 'sample' && !current.demoMode) await demo.mutateAsync(true);
      await queryClient.query({ ...settingsQuery, staleTime: 0 });
      if (destination === 'add')
        await navigate({ to: '/accounts', search: { add: 1 }, replace: true });
      else await navigate({ to: '/', replace: true });
    } catch {
      saving.current = false;
      setFailed(true);
      setBusy('');
    }
  }
  return (
    <main className="relative flex min-h-0 grow overflow-y-auto p-7 max-[600px]:p-4">
      <div aria-hidden className="fixed inset-x-0 top-0 h-10 [app-region:drag]" />
      <PageLight first={institutionColor('leumi')} second={institutionColor('hapoalim')} />
      <PageLight first={institutionColor('discount')} className="mx-auto w-1/3 opacity-50" />
      <div className="relative m-auto flex w-full max-w-[344px] flex-col items-center gap-7 text-center">
        <MarkFan>
          {['leumi', 'hapoalim', 'discount'].map((id, index) => (
            <InstitutionMark key={id} companyId={id} sticker size={68} tilt={(index - 1) * 12} />
          ))}
        </MarkFan>
        <div
          ref={content}
          tabIndex={-1}
          data-setup-step={step}
          className="grid w-full grid-cols-1 gap-6 outline-none"
        >
          <h1 className="text-figure-md font-[650]">{step === 1 ? 'Money Monitor' : t.add}</h1>
          {step === 1 ? (
            <>
              <div className="grid gap-4">
                <SegmentedControl
                  role="radio"
                  label={t.language}
                  value={language}
                  onChange={setLanguageChoice}
                  options={[
                    { value: 'system', label: t.system },
                    { value: 'en', label: 'English' },
                    { value: 'he', label: 'עברית' },
                  ]}
                />
                <SegmentedControl
                  role="radio"
                  label={t.theme}
                  value={theme}
                  onChange={setThemeChoice}
                  options={[
                    { value: 'system', label: t.system },
                    { value: 'light', label: t.light },
                    { value: 'dark', label: t.dark },
                  ]}
                />
              </div>
              <Button size="lg" variant="primary" onClick={() => move(2)}>
                {t.next}
              </Button>
            </>
          ) : (
            <div className="grid gap-2">
              <Button
                size="lg"
                variant="primary"
                busy={busy === 'add'}
                disabled={!!busy}
                onClick={() => void finish('add')}
              >
                {busy === 'add' ? t.saving : t.add}
              </Button>
              <Button
                size="lg"
                busy={busy === 'later'}
                disabled={!!busy}
                onClick={() => void finish('later')}
              >
                {busy === 'later' ? t.saving : t.later}
              </Button>
              <Button
                variant="quiet"
                busy={busy === 'sample'}
                disabled={!!busy}
                onClick={() => void finish('sample')}
              >
                {busy === 'sample' ? t.saving : t.sample}
              </Button>
              <Button
                variant="quiet"
                className="text-muted"
                disabled={!!busy}
                onClick={() => move(1)}
              >
                {t.back}
              </Button>
            </div>
          )}
          {failed && (
            <p role="alert" className="text-critical">
              {t.failed}
            </p>
          )}
        </div>
        <ol aria-label={t.step(step)} className="flex items-center gap-2">
          {[1, 2].map((n) => (
            <li
              key={n}
              aria-current={step === n ? 'step' : undefined}
              aria-label={t.step(n)}
              className="grid size-3 place-items-center"
            >
              {n < step ? (
                <Check size={12} />
              ) : (
                <span className={'size-1.5 rounded-full ' + (n === step ? 'bg-ink' : 'bg-ghost')} />
              )}
            </li>
          ))}
        </ol>
        <details className="text-small text-muted">
          <summary
            className="mx-auto w-fit list-none rounded-full focus-ring"
            aria-label={step === 1 ? t.privacy : t.options}
          >
            <Info size={15} />
          </summary>
          {step === 1 ? t.privacy : t.options}
        </details>
      </div>
    </main>
  );
}

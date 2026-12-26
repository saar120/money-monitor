import { useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { settingsQueries, type OAuthProvider, type AiProvider } from '@/api/settings';
import { http } from '@/api/http';
import { useText } from '@/i18n/text';
import { GroupedRows, GroupRow } from '@/ui/GroupedRows';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/TextField';
import { Failure, Field, Pick, Toggle, type Form } from './controls';
import { texts } from './texts';
export function Advisor({ form }: { form: Form }) {
  const t = useText(texts);
  const { data: providers } = useSuspenseQuery(settingsQueries.aiProviders());
  const chat = providers.find((item) => item.id === form.value('AI_PROVIDER'));
  const batch = providers.find((item) => item.id === (form.value('AI_BATCH_PROVIDER') || chat?.id));
  const separate = Boolean(form.value('AI_BATCH_PROVIDER') || form.value('AI_BATCH_MODEL_ID'));
  const categorization = form.value('CATEGORIZATION_PROVIDER');
  function controls(provider: AiProvider | undefined, isBatch: boolean) {
    const key = isBatch ? 'AI_BATCH_PROVIDER' : 'AI_PROVIDER';
    const modelKey = isBatch ? 'AI_BATCH_MODEL_ID' : 'AI_CHAT_MODEL';
    const thinking = isBatch ? 'AI_BATCH_THINKING_LEVEL' : 'AI_THINKING_LEVEL';
    const modelId =
      form.value(modelKey) ||
      (!isBatch && provider?.id === 'anthropic' ? form.value('ANTHROPIC_MODEL') : '') ||
      provider?.models[0]?.id ||
      '';
    const model = provider?.models.find((item) => item.id === modelId);
    const oauth =
      provider?.id === 'anthropic' || provider?.id === 'openai-codex' ? provider.id : null;
    const connected = oauth && form.saved.oauth[oauth];
    const levels = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
    const auth = connected
      ? 'OAuth'
      : provider?.id === 'anthropic' && form.saved.settings.ANTHROPIC_OAUTH_TOKEN
        ? t.token
        : provider?.hasKey
          ? t.key
          : t.unset;
    return (
      <>
        <Pick
          id={key}
          label={isBatch ? t.batch : t.provider}
          value={provider?.id ?? ''}
          options={providers.map((item) => [item.id, item.hasKey ? `${item.name} ✓` : item.name])}
          onChange={(id) =>
            form.change({
              [key]: id,
              [modelKey]: providers.find((item) => item.id === id)?.models[0]?.id ?? '',
            })
          }
        />
        {provider && (
          <>
            <Pick
              id={modelKey}
              label={isBatch ? t.batchModel : t.model}
              value={modelId}
              options={provider.models.map((item) => [item.id, item.name])}
              onChange={(id) => form.change({ [modelKey]: id })}
            />
            {(!isBatch || provider !== chat) && (
              <>
                <GroupRow
                  label={provider.name}
                  description={modelId}
                  trailing={
                    <span
                      id={isBatch ? 'batch-auth' : 'auth'}
                      className={auth === t.unset ? 'text-critical' : ''}
                    >
                      {auth}
                    </span>
                  }
                />
                {provider.authTypes.includes('api_key') && provider.apiKeyField && (
                  <Field
                    form={form}
                    id={provider.apiKeyField}
                    label={`${provider.name} ${t.key}`}
                    secret
                  />
                )}
                {provider.id === 'opencode-go' && (
                  <a
                    className="block px-4 py-2 text-accent"
                    href="https://opencode.ai/zen/go"
                    target="_blank"
                    rel="noreferrer"
                  >
                    OpenCode Go
                  </a>
                )}
                {oauth && <SignIn key={oauth} provider={oauth} connected={Boolean(connected)} />}
                {provider.id === 'anthropic' && (
                  <Field form={form} id="ANTHROPIC_OAUTH_TOKEN" label={t.token} secret />
                )}
              </>
            )}
            {model?.reasoning && (
              <Pick
                id={thinking}
                label={t.thinking}
                value={form.value(thinking)}
                options={[
                  ...(isBatch ? [['inherit', t.inherit]] : []),
                  ...levels.map((level) => [level, t[level]]),
                ]}
                onChange={(value) => form.change({ [thinking]: value })}
              />
            )}
          </>
        )}
      </>
    );
  }
  return (
    <>
      <GroupedRows>
        {controls(chat, false)}
        <Field form={form} id="AI_MAX_TURNS" label={t.turns} min={1} max={20} />
      </GroupedRows>
      <GroupedRows>
        <Pick
          id="CATEGORIZATION_PROVIDER"
          label={t.unknown}
          value={categorization}
          options={[
            ['local', t.local],
            ['llm', t.llm],
            ['typesafe', 'TypeSafe'],
          ]}
          onChange={(value) => form.change({ CATEGORIZATION_PROVIDER: value })}
        />
        {categorization === 'typesafe' && (
          <Field form={form} id="TYPESAFE_API_KEY" label={`TypeSafe ${t.key}`} secret />
        )}
        {categorization === 'llm' && (
          <>
            <Toggle
              id="separate"
              label={t.separate}
              checked={separate}
              onChange={(on) =>
                form.change({
                  AI_BATCH_PROVIDER: on ? (chat?.id ?? '') : '',
                  AI_BATCH_MODEL_ID: on ? (chat?.models[0]?.id ?? '') : '',
                  AI_BATCH_THINKING_LEVEL: 'inherit',
                })
              }
            />
            {separate && controls(batch, true)}
          </>
        )}
        <a
          className="block px-4 py-2 text-small text-muted"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors · ODbL
        </a>
      </GroupedRows>
    </>
  );
}
function SignIn({ provider, connected }: { provider: OAuthProvider; connected: boolean }) {
  const t = useText(texts);
  const client = useQueryClient();
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [code, setCode] = useState('');
  const path = `/settings/oauth/${provider}`;
  useEffect(() => {
    if (!waiting) return;
    let active = true;
    const timer = setInterval(() => {
      if (busy) return;
      void http
        .get<{ connected: boolean }>(`${path}/status`)
        .then((result) => {
          if (active && result.connected) {
            setWaiting(false);
            setCode('');
            void client.invalidateQueries({ queryKey: ['settings'] });
          }
        })
        .catch(() => {
          if (active) setError(true);
        });
    }, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [busy, waiting, path, client]);
  async function act(action: 'start' | 'complete' | 'cancel' | 'logout') {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      if (action === 'start') {
        const { url } = await http.post<{ url: string }>(`${path}/start`);
        window.open(url, '_blank', 'noopener,noreferrer');
        setWaiting(true);
      } else {
        await http.post(
          `${path}/${action}`,
          action === 'complete' ? { code: code.trim() } : undefined,
        );
        setCode('');
        setWaiting(false);
        await client.invalidateQueries({ queryKey: ['settings'] });
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <GroupRow
        label={waiting ? t.waiting : 'OAuth'}
        trailing={
          waiting ? (
            <>
              <TextField
                className="w-36"
                type="password"
                autoComplete="off"
                aria-label={t.code}
                placeholder={t.code}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && code.trim()) void act('complete');
                }}
              />
              <Button busy={busy} disabled={!code.trim()} onClick={() => void act('complete')}>
                {t.submit}
              </Button>
              <Button disabled={busy} onClick={() => void act('cancel')}>
                {t.cancel}
              </Button>
            </>
          ) : (
            <Button busy={busy} onClick={() => void act(connected ? 'logout' : 'start')}>
              {connected ? t.logout : t.login}
            </Button>
          )
        }
      />
      {error && <Failure />}
    </>
  );
}

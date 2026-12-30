import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useText } from '@/i18n/text';
import { GroupedRows, GroupRow } from '@/ui/GroupedRows';
import { Failure, Field, Pick, Toggle, type Form } from './controls';
import { texts } from './texts';
export function Syncing({ form }: { form: Form }) {
  const t = useText(texts);
  const navigate = useNavigate();
  const presets = [
    ['0 6 * * *', t.am],
    ['0 18 * * *', t.pm],
    ['0 6,18 * * *', t.twice],
  ];
  const cron = form.value('SCRAPE_CRON');
  const [custom, setCustom] = useState(false);
  const zones = [
    ...new Set([
      String(form.saved.settings.SCRAPE_TIMEZONE ?? ''),
      ...Intl.supportedValuesOf('timeZone'),
    ]),
  ]
    .filter(Boolean)
    .sort();
  return (
    <>
      <GroupedRows>
        <Pick
          id="schedule"
          label={t.schedule}
          options={[...presets, ['', t.custom]]}
          value={!custom && presets.some(([key]) => key === cron) ? cron : ''}
          onChange={(value) => {
            setCustom(!value);
            if (value) form.change({ SCRAPE_CRON: value });
            else document.getElementById('SCRAPE_CRON')?.focus();
          }}
        />
        <Field form={form} id="SCRAPE_CRON" label={t.cron} />
        {form.error === 'Invalid SCRAPE_CRON' && <Failure message={t.invalidCron} />}
        <Pick
          id="SCRAPE_TIMEZONE"
          label={t.zone}
          value={form.value('SCRAPE_TIMEZONE')}
          options={zones.map((zone) => [zone, zone])}
          onChange={(value) => form.change({ SCRAPE_TIMEZONE: value })}
        />
        {form.error === 'Invalid SCRAPE_TIMEZONE' && <Failure message={t.invalidZone} />}
        <Field form={form} id="SCRAPE_START_DATE_MONTHS_BACK" label={t.months} min={1} />
        <Field form={form} id="SCRAPE_TIMEOUT" label={t.timeout} min={1} />
        {Object.entries({ ISRACARD_SECTORS: t.sectors, SCRAPE_SHOW_BROWSER: t.browser }).map(
          ([id, label]) => (
            <Toggle
              key={id}
              id={id}
              label={label}
              checked={form.value(id) === 'true'}
              onChange={(value) => form.change({ [id]: value })}
            />
          ),
        )}
      </GroupedRows>
      <GroupedRows>
        <GroupRow label={t.categories} onClick={() => void navigate({ to: '/categories' })} />
      </GroupedRows>
    </>
  );
}

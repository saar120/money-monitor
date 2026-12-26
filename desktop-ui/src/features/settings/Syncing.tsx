import { useNavigate } from '@tanstack/react-router';
import { useText } from '@/i18n/text';
import { GroupedRows, GroupRow } from '@/ui/GroupedRows';
import { Field, Pick, Toggle, type Form } from './controls';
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
  return (
    <>
      <GroupedRows>
        <Pick
          id="schedule"
          label={t.schedule}
          options={[...presets, ['', t.custom]]}
          value={presets.some(([key]) => key === cron) ? cron : ''}
          onChange={(value) => form.change({ SCRAPE_CRON: value })}
        />
        <Field form={form} id="SCRAPE_CRON" label={t.cron} />
        <Field form={form} id="SCRAPE_TIMEZONE" label={t.zone} />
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

import { useMutation } from '@tanstack/react-query';
import { toggleDemoMode } from '@/api/demo';
import { useText } from '@/i18n/text';
import { GroupedRows, GroupRow } from '@/ui/GroupedRows';
import { Failure, Field, Toggle, type Form } from './controls';
import { texts } from './texts';
export function Data({ form }: { form: Form }) {
  const t = useText(texts);
  const demo = useMutation({
    ...toggleDemoMode,
    meta: { ...toggleDemoMode.meta, showsOwnError: true },
  });
  return (
    <>
      {form.saved.isElectron && (
        <GroupedRows>
          <GroupRow
            label={t.folder}
            description={
              <bdi className="select-text" title={form.saved.dataDir}>
                {form.saved.dataDir}
              </bdi>
            }
          />
          <Field form={form} id="CREDENTIALS_MASTER_KEY" label={t.master} secret />
          <p className="px-4 py-3 text-small text-critical">{t.warning}</p>
        </GroupedRows>
      )}
      <GroupedRows>
        <Toggle
          id="demo"
          label={t.demo}
          checked={form.saved.demoMode}
          disabled={demo.isPending}
          onChange={(value) => demo.mutate(value)}
        />
        {demo.isError && <Failure />}
      </GroupedRows>
    </>
  );
}

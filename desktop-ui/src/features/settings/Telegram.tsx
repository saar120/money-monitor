import { useText } from '@/i18n/text';
import { GroupedRows } from '@/ui/GroupedRows';
import { Field, type Form } from './controls';
import { texts } from './texts';
export function Telegram({ form }: { form: Form }) {
  const t = useText(texts);
  return (
    <GroupedRows>
      <Field form={form} id="TELEGRAM_BOT_TOKEN" label={t.bot} secret />
      <Field form={form} id="TELEGRAM_ALLOWED_USERS" label={t.users} />
    </GroupedRows>
  );
}

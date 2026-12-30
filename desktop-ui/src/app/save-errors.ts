import { queryClient } from '@/api/query-client';
import { currentLanguage } from '@/i18n/language';
import { defineText } from '@/i18n/text';
import { toasts } from '@/ui/toast';

const texts = defineText({
  en: { title: 'Could not save. Try again.' },
  he: { title: 'לא ניתן לשמור. נסו שוב.' },
});

/** No failed write goes unnoticed: unless its screen shows the error itself, a message does. */
export function reportSaveErrors(): void {
  queryClient.getMutationCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'error') return;
    if (event.mutation.meta?.showsOwnError) return;
    toasts.add({ title: texts[currentLanguage()].title, priority: 'high' });
  });
}

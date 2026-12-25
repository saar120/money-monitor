import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useEffect } from 'react';
import { defineText, useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Page } from '@/ui/Page';

const texts = defineText({
  en: { title: 'Something went wrong', retry: 'Try again' },
  he: { title: 'משהו השתבש', retry: 'ניסיון חוזר' },
});

/** Shown in place of a page that crashed. The rest of the app keeps working. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const text = useText(texts);
  const router = useRouter();
  useEffect(() => console.error(error), [error]);

  return (
    <Page title={text.title}>
      <Button
        className="m-6"
        onClick={() => {
          reset();
          void router.invalidate();
        }}
      >
        {text.retry}
      </Button>
    </Page>
  );
}

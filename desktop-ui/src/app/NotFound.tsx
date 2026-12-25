import { Link } from '@tanstack/react-router';
import { defineText, useText } from '@/i18n/text';
import { Page } from '@/ui/Page';

const texts = defineText({
  en: { title: 'Page not found', home: 'Go to Home' },
  he: { title: 'הדף לא נמצא', home: 'מעבר לבית' },
});

export function NotFound() {
  const text = useText(texts);
  return (
    <Page title={text.title}>
      <Link to="/" className="m-6 inline-block text-accent">
        {text.home}
      </Link>
    </Page>
  );
}

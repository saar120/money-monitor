import { Link } from '@tanstack/react-router';
import { defineText, useText } from '@/i18n/text';
import { PageFrame } from '@/ui/PageFrame';

const texts = defineText({
  en: { title: 'Page not found', home: 'Go to Home' },
  he: { title: 'הדף לא נמצא', home: 'מעבר לבית' },
});

export function NotFound() {
  const text = useText(texts);
  return (
    <PageFrame title={text.title}>
      <Link to="/" className="inline-block text-accent">
        {text.home}
      </Link>
    </PageFrame>
  );
}

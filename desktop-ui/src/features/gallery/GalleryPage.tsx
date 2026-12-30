import type { ComponentType } from 'react';
import { setLanguageChoice, useLanguage } from '@/i18n/language';
import { setThemeChoice, useThemeChoice } from '@/platform/theme';
import { Button } from '@/ui/Button';
import { Page } from '@/ui/Page';

interface GallerySection {
  title: string;
  /** Its own file name, without the number that orders it, is the address: `/gallery#charts`. */
  default: ComponentType;
}

/** A file in `sections/` appears here by itself. */
const sections = Object.entries(
  import.meta.glob<GallerySection>('./sections/*.tsx', { eager: true }),
)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, section]) => ({ ...section, id: /\d+-(.+)\.tsx$/.exec(path)![1]! }));

const platforms = ['browser', 'mac', 'windows'] as const;

export function GalleryPage() {
  const theme = useThemeChoice();
  const language = useLanguage();
  return (
    <Page
      title="Gallery"
      wide
      toolbar={
        <>
          {platforms.map((platform) => (
            <Button
              key={platform}
              onClick={() => (document.documentElement.dataset.platform = platform)}
            >
              {platform}
            </Button>
          ))}
          <Button onClick={() => setLanguageChoice(language === 'he' ? 'en' : 'he')}>
            {language === 'he' ? 'English' : 'עברית'}
          </Button>
          <Button onClick={() => setThemeChoice(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? 'Light' : 'Dark'}
          </Button>
        </>
      }
    >
      <div className="grid gap-16 p-7">
        {sections.map(({ id, title, default: Section }) => (
          <section key={id} id={id} aria-label={title} className="grid gap-5">
            <h2 className="text-heading">{title}</h2>
            <Section />
          </section>
        ))}
      </div>
    </Page>
  );
}

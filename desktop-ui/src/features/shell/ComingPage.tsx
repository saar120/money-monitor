import { useText } from '@/i18n/text';
import { Page } from '@/ui/Page';
import { destinationTexts } from './destinations';

/** Holds a route's place until stage 3 builds its page. Delete it with the last use. */
export function ComingPage({ name }: { name: keyof typeof destinationTexts.en }) {
  return <Page title={useText(destinationTexts)[name]}>{null}</Page>;
}

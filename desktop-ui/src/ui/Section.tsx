import { QueryErrorResetBoundary } from '@tanstack/react-query';
import { Component, Suspense, type ReactNode } from 'react';
import { defineText, useText } from '@/i18n/text';
import { Button } from './Button';
import { Strip } from './Strip';

const texts = defineText({
  en: { failed: 'This data could not load.', retry: 'Retry' },
  he: { failed: 'לא ניתן לטעון את הנתונים.', retry: 'ניסיון חוזר' },
});

interface SectionProps {
  /** Same size as the loaded content, so nothing jumps. */
  loading?: ReactNode;
  /** What the content shows, such as its filters. After a failure, a new value tries again. */
  shows?: unknown;
  children: ReactNode;
}

/**
 * Wraps a part of a page that reads its own data with `useSuspenseQuery`. If that data fails to
 * load, only this part says so and offers a retry; the rest of the page keeps working.
 */
export function Section({ loading = null, shows, children }: SectionProps) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <ErrorBoundary onReset={reset} shows={shows}>
          <Suspense fallback={<div aria-busy="true">{loading}</div>}>{children}</Suspense>
        </ErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  );
}

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const text = useText(texts);
  return (
    <Strip
      tone="critical"
      role="alert"
      className="my-2"
      action={
        <Button variant="secondary" onClick={onRetry}>
          {text.retry}
        </Button>
      }
    >
      <span>{text.failed}</span>
    </Strip>
  );
}

/** React still needs a class to catch errors. This is the only one. */
class ErrorBoundary extends Component<
  { onReset: () => void; shows: unknown; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidUpdate(previous: { shows: unknown }) {
    if (this.state.failed && previous.shows !== this.props.shows) this.retry();
  }

  private readonly retry = () => {
    this.props.onReset();
    this.setState({ failed: false });
  };

  override render() {
    return this.state.failed ? <LoadFailed onRetry={this.retry} /> : this.props.children;
  }
}

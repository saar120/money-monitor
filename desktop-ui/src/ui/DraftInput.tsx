import {
  useEffect,
  useEffectEvent,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import { cn } from '@/lib/cn';
import { matchesShortcut } from '@/platform/shortcuts';
import { inputClass } from './Field';

interface Draft {
  value: string;
  /** Called with the finished text, and only when it differs from `value`. */
  onCommit: (text: string) => void;
  invalid?: boolean;
}

/**
 * Keeps typing to itself until the person is done: on leaving the field, on Enter, or when the
 * field goes away. Escape brings the saved text back.
 */
function useDraft({ value, onCommit }: Draft, finishes: (event: KeyboardEvent) => boolean) {
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    if (draft === null) return;
    setDraft(null);
    if (draft !== value) onCommit(draft);
  }
  const commitUnsaved = useEffectEvent(commit);
  useEffect(() => () => commitUnsaved(), []);

  return {
    value: draft ?? value,
    onChange: (event: SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(event.currentTarget.value),
    onBlur: commit,
    onKeyDown: (event: KeyboardEvent) => {
      if (finishes(event)) commit();
      if (event.key === 'Escape' && draft !== null && draft !== value) {
        event.preventDefault();
        event.stopPropagation();
        setDraft(null);
      }
    },
  };
}

type Native<Tag extends 'input' | 'textarea'> = Omit<ComponentProps<Tag>, keyof Draft> & Draft;

export function DraftInput({
  value,
  onCommit,
  invalid = false,
  className,
  ...props
}: Native<'input'>) {
  const draft = useDraft({ value, onCommit }, (event) => event.key === 'Enter');
  return (
    <input
      {...props}
      {...draft}
      aria-invalid={invalid || undefined}
      className={cn(inputClass, className)}
    />
  );
}

export function DraftTextarea({
  value,
  onCommit,
  invalid = false,
  className,
  ...props
}: Native<'textarea'>) {
  const draft = useDraft({ value, onCommit }, (event) =>
    matchesShortcut(event.nativeEvent, 'Enter'),
  );
  return (
    <textarea
      {...props}
      {...draft}
      aria-invalid={invalid || undefined}
      className={cn(inputClass, 'h-auto min-h-20 resize-y py-2', className)}
    />
  );
}

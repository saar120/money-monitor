import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { shortcutLabel, useFind } from '@/platform/shortcuts';
import { Kbd } from './Button';

const texts = defineText({
  en: { clear: 'Clear search' },
  he: { clear: 'ניקוי חיפוש' },
});

interface SearchFieldProps {
  label: string;
  value: string;
  /** Called when typing pauses, and at once when the text is cleared. */
  onSearch: (text: string) => void;
  /** Set `false` to skip binding Cmd/Ctrl+F (for example in secondary search inputs). */
  bindFind?: boolean;
  className?: string;
}

/** The page's search. Find (Command or Control F) leads here. */
export function SearchField({
  label,
  value,
  onSearch,
  bindFind = true,
  className,
}: SearchFieldProps) {
  const textsResolved = useText(texts);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [text, setText] = useState(value);
  // `value` follows our own typing with a delay. Ignore echoes of values we sent so typing
  // across overlapping navigations never loses letters; only external changes replace `text`.
  const [inFlight, setInFlight] = useState<string[]>([]);
  const [received, setReceived] = useState(value);
  if (value !== received) {
    setReceived(value);
    const echo = inFlight.indexOf(value);
    if (echo !== -1) {
      setInFlight(inFlight.slice(echo + 1));
    } else {
      setInFlight([]);
      setText(value);
    }
  }

  useFind(() => {
    if (bindFind) input.current?.select();
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(next: string) {
    setText(next);
    clearTimeout(timer.current);
    const lastSent = inFlight.at(-1) ?? received;
    const send = () => {
      if (next === lastSent) return;
      setInFlight((pending) => [...pending, next]);
      onSearch(next);
    };
    if (next) timer.current = setTimeout(send, 250);
    else send();
  }

  return (
    <div className={cn('relative flex h-8 items-center gap-2 px-2.5 control-field', className)}>
      <Search size={14} aria-hidden className="shrink-0 text-faint" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={label}
        maxLength={200}
        value={text}
        onChange={(event) => change(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !text) return;
          event.preventDefault();
          change('');
        }}
        className="h-full min-w-0 grow bg-transparent text-body text-ink outline-none select-text placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
      />
      {text ? (
        <button
          type="button"
          aria-label={textsResolved.clear}
          onClick={() => {
            change('');
            input.current?.focus();
          }}
          className="grid size-5 shrink-0 place-items-center rounded-[5px] text-muted press-scale hover:bg-press hover:text-ink focus-ring"
        >
          <X size={12} aria-hidden />
        </button>
      ) : (
        bindFind && <Kbd className="bg-hover text-faint">{shortcutLabel('f')}</Kbd>
      )}
    </div>
  );
}

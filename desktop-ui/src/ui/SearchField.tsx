import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { shortcutLabel, useFind } from '@/platform/shortcuts';
import { inputClass } from './Field';
import { cn } from '@/lib/cn';

interface SearchFieldProps {
  label: string;
  value: string;
  /** Called when typing pauses, and at once when the text is cleared. */
  onSearch: (text: string) => void;
  className?: string;
}

/** The page's search. Find (Command or Control F) leads here. */
export function SearchField({ label, value, onSearch, className }: SearchFieldProps) {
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

  useFind(() => input.current?.select());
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
    <label className={cn('relative flex items-center', className)}>
      <Search size={14} aria-hidden className="absolute start-2 text-muted" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        // Isolated, or Hebrew around it would turn ⌘F into F⌘.
        placeholder={`${label}  \u2066${shortcutLabel('f')}\u2069`}
        maxLength={200}
        value={text}
        onChange={(event) => change(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !text) return;
          event.preventDefault();
          change('');
        }}
        className={cn(inputClass, 'w-full ps-7')}
      />
    </label>
  );
}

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
  // `value` follows our own typing with a delay. Only a value we did not send replaces the text.
  const [sent, setSent] = useState(value);
  const [received, setReceived] = useState(value);
  if (value !== received) {
    setReceived(value);
    if (value !== sent) {
      setSent(value);
      setText(value);
    }
  }

  useFind(() => input.current?.select());
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(next: string) {
    setText(next);
    clearTimeout(timer.current);
    const send = () => {
      setSent(next);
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
        placeholder={`${label}  ${shortcutLabel('f')}`}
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

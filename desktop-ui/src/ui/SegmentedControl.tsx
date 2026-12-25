import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import { Tabs } from '@base-ui/react/tabs';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string> {
  /** Accessible name for the tablist or radio group. */
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  /** `tabs` for switching views, `radio` for picking a setting value. */
  role?: 'tabs' | 'radio';
  size?: 'md' | 'bar';
  className?: string;
}

const trackBase =
  'relative inline-grid auto-cols-fr grid-flow-col items-center rounded-control bg-fill p-[3px]';
const trackHeight = { md: 'h-[30px]', bar: 'h-8' };
const thumbBase =
  'pointer-events-none absolute top-[3px] bottom-[3px] left-0 rounded-[max(2px,calc(var(--radius-control)-3px))] bg-raised shadow-[0_0_0_var(--hair)_var(--line),0_1px_2px_rgb(14_15_18/0.08)]';
const itemBase =
  'relative z-1 inline-flex h-full items-center justify-center gap-1.5 rounded-[max(2px,calc(var(--radius-control)-3px))] px-2.5 text-body font-medium whitespace-nowrap text-muted transition-colors duration-120 ease-out hover:text-ink focus-ring-inset data-disabled:opacity-45 motion-reduce:transition-none';

/** Segmented switch with a sliding thumb on a quiet `fill` track. */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  role = 'tabs',
  size = 'md',
  className,
}: SegmentedControlProps<T>) {
  if (role === 'radio') {
    return (
      <RadioSegmented
        label={label}
        value={value}
        options={options}
        onChange={onChange}
        size={size}
        className={className}
      />
    );
  }
  return (
    <TabsSegmented
      label={label}
      value={value}
      options={options}
      onChange={onChange}
      size={size}
      className={className}
    />
  );
}

function TabsSegmented<T extends string>({
  label,
  value,
  options,
  onChange,
  size,
  className,
}: Omit<SegmentedControlProps<T>, 'role'> & { size: 'md' | 'bar' }) {
  const [instant, setInstant] = useState(false);

  return (
    <Tabs.Root
      value={value}
      onValueChange={(next, details) => {
        const keyboard = details.event instanceof KeyboardEvent;
        setInstant(keyboard);
        if (typeof next === 'string' && next !== value) onChange(next as T);
      }}
      className={cn('inline-flex', className)}
    >
      <Tabs.List aria-label={label} className={cn(trackBase, trackHeight[size], 'w-full')}>
        <Tabs.Indicator
          className={cn(
            thumbBase,
            'w-(--active-tab-width) translate-x-(--active-tab-left)',
            !instant &&
              'transition-[transform,width] duration-180 ease-in-out motion-reduce:transition-none',
          )}
        />
        {options.map((option) => (
          <Tabs.Tab
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            onClick={(event) => setInstant(event.detail === 0)}
            className={cn(itemBase, 'data-active:font-[550] data-active:text-ink')}
          >
            {option.icon}
            <span>{option.label}</span>
          </Tabs.Tab>
        ))}
      </Tabs.List>
    </Tabs.Root>
  );
}

function RadioSegmented<T extends string>({
  label,
  value,
  options,
  onChange,
  size,
  className,
}: Omit<SegmentedControlProps<T>, 'role'> & { size: 'md' | 'bar' }) {
  const groupRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef(new Map<string, HTMLElement>());
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  const [instant, setInstant] = useState(true);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const measure = () => {
      const active = itemsRef.current.get(value);
      if (!active) return;
      const groupRect = group.getBoundingClientRect();
      const itemRect = active.getBoundingClientRect();
      setThumb({ left: itemRect.left - groupRect.left, width: itemRect.width });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(group);
    return () => observer.disconnect();
  }, [value, options]);

  return (
    <RadioGroup
      ref={groupRef}
      aria-label={label}
      value={value}
      onValueChange={(next, details) => {
        const keyboard = details.event instanceof KeyboardEvent;
        setInstant(keyboard);
        if (next !== value) onChange(next);
      }}
      className={cn(trackBase, trackHeight[size], className)}
    >
      {thumb && (
        <span
          aria-hidden
          style={{
            transform: `translateX(${thumb.left}px)`,
            width: `${thumb.width}px`,
          }}
          className={cn(
            thumbBase,
            !instant &&
              'transition-[transform,width] duration-180 ease-in-out motion-reduce:transition-none',
          )}
        />
      )}
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          ref={(node) => {
            if (node) itemsRef.current.set(option.value, node);
            else itemsRef.current.delete(option.value);
          }}
          onClick={(event) => setInstant(event.detail === 0)}
          className={cn(itemBase, 'data-checked:font-[550] data-checked:text-ink')}
        >
          {option.icon}
          <span>{option.label}</span>
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}

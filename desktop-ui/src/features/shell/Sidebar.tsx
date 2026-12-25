import { useQuery } from '@tanstack/react-query';
import { Link, type LinkProps } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { transactionQueries } from '@/api/transactions';
import { useText } from '@/i18n/text';
import { bridge } from '@/platform/bridge';
import { ariaShortcut, shortcutLabel } from '@/platform/shortcuts';
import { destinationTexts, management, planning, primary, settings } from './destinations';

export function Sidebar() {
  const text = useText(destinationTexts);
  const reviewCount = useQuery(transactionQueries.reviewCount()).data ?? 0;
  const link = (item: Destination) => (
    <NavLink
      key={item.name}
      {...item}
      label={text[item.name]}
      count={item.name === 'review' ? reviewCount : 0}
    />
  );

  return (
    <aside
      aria-label={text.navigation}
      className="flex w-52 shrink-0 flex-col border-e border-line bg-fill"
    >
      {/* Also where the traffic lights sit on a Mac. */}
      <div className="drag-region h-12 shrink-0" />
      <nav className="flex grow flex-col gap-4 overflow-y-auto overscroll-contain px-3">
        <div className="grid gap-0.5">{primary.map(link)}</div>
        <Group label={text.planning}>{planning.map(link)}</Group>
        <Group label={text.manage}>{management.map(link)}</Group>
      </nav>
      <div className="p-3">{link(settings)}</div>
    </aside>
  );
}

interface Destination {
  to: LinkProps['to'];
  name: Exclude<keyof typeof destinationTexts.en, 'navigation' | 'planning' | 'manage'>;
  icon: LucideIcon;
  shortcut?: string;
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="grid gap-0.5">
      <p aria-hidden className="px-2 pb-1 text-micro text-muted">
        {label}
      </p>
      {children}
    </div>
  );
}

function NavLink(props: Destination & { label: string; count: number }) {
  const { to, icon: Icon, label, shortcut, count } = props;
  return (
    <Link
      to={to}
      // Home is a prefix of every address, so it is current only on itself.
      activeOptions={{ exact: to === '/', includeSearch: false }}
      activeProps={{ className: 'bg-raised font-medium dark:bg-press' }}
      aria-label={label}
      aria-keyshortcuts={shortcut && bridge ? ariaShortcut(shortcut) : undefined}
      draggable={false}
      className="flex h-8 items-center gap-2.5 rounded-control px-2"
    >
      <Icon size={16} aria-hidden />
      <span className="grow truncate">{label}</span>
      {count > 0 && <span className="text-micro text-muted">{count}</span>}
      {shortcut && bridge && (
        <kbd aria-hidden className="font-sans text-micro text-muted">
          {shortcutLabel(shortcut)}
        </kbd>
      )}
    </Link>
  );
}

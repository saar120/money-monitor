import { Autocomplete } from '@base-ui/react/autocomplete';
import { Dialog } from '@base-ui/react/dialog';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  Landmark,
  PiggyBank,
  Languages,
  Moon,
  Receipt,
  RefreshCw,
  Search,
  Store,
  Sun,
  Tag,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { categoryQueries } from '@/api/categories';
import { startSyncAll, isSyncActive } from '@/api/sync';
import { transactionQueries } from '@/api/transactions';
import { formatAmountParts } from '@/i18n/format';
import { setLanguageChoice, useLanguage } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { merchantName } from '@/lib/merchant';
import { shortcutLabel } from '@/platform/shortcuts';
import { setThemeChoice } from '@/platform/theme';
import { LoadFailed } from '@/ui/Section';
import { useCurrentCommands, type Command } from './commands';
import { match } from './match';
import { paletteTexts } from './texts';

type Props = { destinations: Command[] };
export function Palette({ destinations }: Props) {
  const [mode, setMode] = useState<'search' | 'shortcuts' | null>(null);
  const page = useCurrentCommands();
  const [recent, setRecent] = useState<Command[]>([]);
  useEffect(() => {
    function open() {
      setMode('search');
    }
    function key(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        document.querySelector('[role="dialog"],[role="alertdialog"],[role="listbox"]')
      )
        return;
      const modifier = event.metaKey || event.ctrlKey;
      if (
        !modifier &&
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.matches('input,textarea,select'))
      )
        return;
      const key = modifier ? shortcutLabel(event.key) : event.key;
      const command = page.find((item) => item.keys?.toLowerCase() === key.toLowerCase());
      if (key === '?' || command) {
        event.preventDefault();
        if (command) command.run();
        else setMode('shortcuts');
      }
    }
    window.addEventListener('mm:open-palette', open);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mm:open-palette', open);
      window.removeEventListener('keydown', key);
    };
  }, [page]);
  return (
    <Dialog.Root
      open={mode !== null}
      onOpenChange={(open) => {
        if (!open) setMode(null);
      }}
    >
      {mode && (
        <Results
          shortcuts={mode === 'shortcuts'}
          destinations={destinations}
          page={page}
          recent={recent}
          close={() => setMode(null)}
          remember={(command) =>
            setRecent((previous) =>
              [command, ...previous.filter((item) => item.id !== command.id)].slice(0, 4),
            )
          }
        />
      )}
    </Dialog.Root>
  );
}

type Row = Command & { group: string; amount?: string };
function Results({
  shortcuts,
  destinations,
  page,
  recent,
  close,
  remember,
}: Props & {
  shortcuts: boolean;
  page: readonly Command[];
  recent: Command[];
  close: () => void;
  remember: (command: Command) => void;
}) {
  const text = useText(paletteTexts);
  const language = useLanguage();
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const query = value.trim();
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 120);
    return () => clearTimeout(timer);
  }, [query]);
  const ready = !shortcuts && query !== '' && query === debounced;
  const categories = useQuery({ ...categoryQueries.all(), retryOnMount: false });
  const server = useInfiniteQuery({
    ...transactionQueries.list({ search: query, includeMerchants: true }),
    enabled: ready,
  });
  const sync = useMutation(startSyncAll);
  const dark = document.documentElement.dataset.theme === 'dark';
  const rows: Row[] = [];
  function group(title: string, commands: readonly Command[]) {
    for (const command of commands) {
      if (shortcuts && !command.keys) continue;
      rows.push({ ...command, group: title });
    }
  }
  group(text.page, match(page, query));
  if (!query && !shortcuts) group(text.recent, recent);
  group(text.go, match(destinations, query));
  if (query && !shortcuts) {
    group(
      text.categories,
      match(
        (categories.data ?? []).map((category) => ({
          id: `category:${category.name}`,
          label: category.label,
          words: [category.name],
          icon: Tag,
          run: () =>
            void navigate({ to: '/explore/category/$name', params: { name: category.name } }),
        })),
        query,
      ).slice(0, 5),
    );
    group(
      text.actions,
      match<Command>(
        [
          {
            id: 'new-budget',
            label: text.newBudget,
            icon: PiggyBank,
            run: () => void navigate({ to: '/budgets', search: { add: 1 } }),
          },
          {
            id: 'add-account',
            label: text.addAccount,
            icon: Landmark,
            run: () => void navigate({ to: '/accounts', search: { add: 1 } }),
          },
          {
            id: 'sync',
            label: text.sync,
            icon: RefreshCw,
            run: () => {
              if (!isSyncActive() && !sync.isPending) sync.mutate();
            },
          },
          {
            id: 'theme',
            label: dark ? text.light : text.dark,
            words: ['theme', 'ערכת נושא', dark ? 'light' : 'dark', dark ? 'בהיר' : 'כהה'],
            icon: dark ? Sun : Moon,
            run: () => setThemeChoice(dark ? 'light' : 'dark'),
          },
          {
            id: 'language',
            label: text.language,
            words: ['English', 'עברית', 'language', 'שפה'],
            icon: Languages,
            run: () => setLanguageChoice(language === 'he' ? 'en' : 'he'),
          },
        ],
        query,
      ),
    );
    const transactions = ready ? (server.data?.pages[0]?.transactions ?? []) : [];
    const merchants = ready
      ? [...new Set(server.data?.pages[0]?.merchants?.map(merchantName))]
      : [];
    group(
      text.merchants,
      match(
        merchants.map((name) => ({
          id: `merchant:${name}`,
          label: name,
          icon: Store,
          run: () => void navigate({ to: '/explore/merchant/$name', params: { name } }),
        })),
        query,
      ).slice(0, 5),
    );
    for (const transaction of transactions.slice(0, 5)) {
      rows.push({
        group: text.transactions,
        id: `transaction:${transaction.id}`,
        label: transaction.description,
        icon: Receipt,
        amount: formatAmountParts(transaction.chargedAmount, transaction.chargedCurrency).text,
        run: () =>
          void navigate({
            to: '/transactions',
            search: { transactionId: transaction.id, search: query },
          }),
      });
    }
  }
  const title = shortcuts ? text.shortcuts : text.search;
  const ids = rows.map((row) => `${row.group}:${row.id}`);
  function choose(row: Row) {
    if (
      row.group === text.merchants ||
      row.group === text.transactions ||
      row.group === text.categories
    )
      remember(row);
    close();
    row.run();
  }
  return (
    <Dialog.Portal>
      <Dialog.Backdrop className="fixed inset-0 z-50 bg-ink/4" />
      <Dialog.Popup
        initialFocus={input}
        className="fixed start-1/2 top-[18%] z-50 w-[min(640px,94vw)] -translate-x-1/2 overflow-hidden rounded-object bg-raised text-body text-ink shadow-panel rtl:translate-x-1/2"
      >
        <Dialog.Title className="sr-only">{title}</Dialog.Title>
        <Autocomplete.Root
          inline
          open
          filter={null}
          autoHighlight="always"
          keepHighlight
          items={ids}
          value={value}
          onValueChange={setValue}
          onOpenChange={(_, details) => {
            if (details.reason === 'escape-key') close();
          }}
        >
          <div className="flex h-[52px] items-center gap-3 border-b border-line px-5">
            <Search size={18} className="text-muted" />
            <Autocomplete.Input
              ref={input}
              aria-label={title}
              placeholder={title}
              maxLength={200}
              className="grow bg-transparent text-[16px] outline-none"
            />
          </div>
          <div className="max-h-[70vh] overflow-y-auto p-2">
            <Autocomplete.List>
              {rows.map((row, index) => (
                <div key={ids[index]}>
                  {rows[index - 1]?.group !== row.group && (
                    <div className="px-3 py-1 text-small font-medium text-muted">{row.group}</div>
                  )}
                  <Autocomplete.Item
                    value={ids[index]}
                    index={index}
                    onClick={() => choose(row)}
                    className="flex h-10 items-center gap-3 rounded-control px-3 data-highlighted:bg-selected"
                  >
                    <span className="grid size-6 shrink-0 place-items-center">
                      {row.icon ? <row.icon size={18} /> : row.mark}
                    </span>
                    <bdi className="grow truncate">{row.label}</bdi>
                    <span dir="ltr" className="shrink-0 text-muted tabular-nums">
                      {row.amount ?? row.keys}
                    </span>
                  </Autocomplete.Item>
                </div>
              ))}
            </Autocomplete.List>
            {query && categories.isError && (
              <LoadFailed onRetry={() => void categories.refetch()} />
            )}
            {ready && server.isError && <LoadFailed onRetry={() => void server.refetch()} />}
            {ready && server.isLoading && (
              <div className="h-10 animate-pulse rounded-control bg-fill" />
            )}
            {!rows.length && (shortcuts || (ready && server.isSuccess && categories.isSuccess)) && (
              <p className="p-4 text-center text-muted">{text.empty}</p>
            )}
          </div>
        </Autocomplete.Root>
      </Dialog.Popup>
    </Dialog.Portal>
  );
}

import { categoryPalette } from '@shared/design/tokens';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useRouter, useSearch } from '@tanstack/react-router';
import { Check, ChevronLeft, Ellipsis, Plus, X } from 'lucide-react';
import { useState, useRef } from 'react';
import { categoryQueries, createCategory, updateCategory, deleteCategory } from '@/api/categories';
import { ApiError } from '@/api/errors';
import { memberQueries } from '@/api/members';
import { usePageCommands } from '@/domain/commands';
import { useText } from '@/i18n/text';
import { parseOwner } from '@/lib/owner';
import { useShortcut } from '@/platform/shortcuts';
import { Button } from '@/ui/Button';
import { LeaveGuard } from '@/ui/LeaveGuard';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuItem } from '@/ui/Menu';
import { Page } from '@/ui/Page';
import { LoadFailed } from '@/ui/Section';
import { Select } from '@/ui/Select';
import { Skeleton } from '@/ui/Skeleton';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { useEscape } from '@/ui/use-escape';
import { draft, fields, identifier, validColor, type Draft, type Fields } from './model';
import { Recategorize } from './Recategorize';
import { Tile } from './Tile';
import { checkCurrent } from './writes';
import { texts } from './texts';

const grid = 'grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-3 py-3';
export function CategoriesPage() {
  const t = useText(texts);
  const router = useRouter();
  const categories = useQuery({ ...categoryQueries.all(), retryOnMount: false });
  const members = useQuery({ ...memberQueries.all(), retryOnMount: false });
  const [selection, setSelection] = useState<Draft | null>();
  const [next, setNext] = useState<Draft | null | 'back'>();
  const [bulk, setBulk] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const create = useMutation({
    ...createCategory,
    meta: { ...createCategory.meta, showsOwnError: true },
  });
  const update = useMutation({
    ...updateCategory,
    meta: { ...updateCategory.meta, showsOwnError: true },
  });
  const remove = useMutation({
    ...deleteCategory,
    meta: { ...deleteCategory.meta, showsOwnError: true },
  });
  const { category: requested } = useSearch({ from: '/categories/' });
  const first =
    categories.data?.find((item) => item.name === requested) ??
    (window.matchMedia('(min-width: 1120px)').matches ? categories.data?.[0] : undefined);
  const current = selection === undefined && first ? draft(first) : selection;
  const value = current?.value;
  const category = current?.category;
  const dirty = current && JSON.stringify(value) !== JSON.stringify(fields(category));
  const owners = [
    { value: 'unassigned', label: t.none, disabled: false },
    { value: 'shared', label: t.shared, disabled: false },
    ...(members.data ?? []).map((member) => ({
      value: `member:${member.id}`,
      label: member.name,
      disabled: !member.isActive,
    })),
  ];
  const owner = (key: string) => owners.find((option) => option.value === key)?.label ?? '—';
  const validName = value && /^[a-z0-9_-]{1,50}$/.test(identifier(value.name));
  const valid = value && value.label.trim() && validName && validColor(value.color);
  function choose(target: Draft | null | 'back') {
    setNext(undefined);
    setSaved(false);
    setError('');
    if (target === 'back') {
      if (router.history.canGoBack()) router.history.back();
      else void router.navigate({ to: '/explore' });
      return;
    }
    if (target === failed) setFailed(undefined);
    setSelection(target);
    if (requested)
      void router.navigate({ to: '/categories', search: {}, replace: true, resetScroll: false });
  }
  function request(target: Draft | null | 'back') {
    if (busy) return;
    if (error && current && target === null) {
      setFailed(current);
      choose(null);
      return;
    }

    if (dirty) setNext(target);
    else choose(target);
  }
  function change(part: Partial<Fields>) {
    if (!current) return;
    setSelection({ ...current, value: { ...current.value, ...part } });
    setError('');
    setSaved(false);
  }
  async function write(erase: boolean) {
    if (!value || writing.current || (!erase && !valid)) return;
    writing.current = true;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      if (category) await checkCurrent(category);
      if (erase && category) {
        await remove.mutateAsync(category.id);
        const remaining = categories.data?.find((item) => item.id !== category.id);
        choose(
          remaining && window.matchMedia('(min-width: 1120px)').matches ? draft(remaining) : null,
        );
      } else {
        const parsed = parseOwner(value.owner);
        const body = {
          label: value.label.trim(),
          color: value.color.toLowerCase(),
          defaultOwnerType: parsed.type,
          defaultOwnerMemberId: parsed.memberId ?? null,
        };
        const rules = value.rules.trim();
        const result = category
          ? await update.mutateAsync({
              ...body,
              id: category.id,
              rules: rules || null,
              ignoredFromStats: value.ignored,
            })
          : await create.mutateAsync({
              ...body,
              name: identifier(value.name),
              rules: rules || undefined,
            });
        setSelection(draft(result.category));
        setSaved(true);
      }
      if (failed?.category?.id === category?.id) setFailed(undefined);
    } catch (reason) {
      const conflict = reason instanceof ApiError && reason.status === 409;
      if (conflict && reason.code === 'category_changed') setError(t.changed);
      else if (erase) setError(conflict ? t.inUse : t.deleteFailed);
      else setError(conflict ? (category ? t.changed : t.duplicate) : t.failed);
    } finally {
      writing.current = false;
      setBusy(false);
      setDeleting(false);
    }
  }
  useShortcut('s', () => {
    if (current && !bulk && !deleting && next === undefined) void write(false);
  });
  useEscape(() => {
    if (
      current &&
      !bulk &&
      !deleting &&
      next === undefined &&
      window.matchMedia('(min-width: 1120px)').matches
    )
      request(null);
  });
  const disabled = busy || !categories.data;
  usePageCommands(
    disabled
      ? []
      : [{ id: 'new-category', label: t.create, icon: Plus, run: () => request(draft()) }],
  );
  return (
    <Page
      title={t.title}
      heading={
        <div className="flex items-center gap-2 text-title">
          <IconButton label={t.back} disabled={busy} onClick={() => request('back')}>
            <ChevronLeft className="rtl:rotate-180" size={16} />
          </IconButton>
          {t.title} · {categories.data?.length ?? '—'}
        </div>
      }
      toolbar={
        <>
          <Button variant="primary" disabled={disabled} onClick={() => request(draft())}>
            <Plus size={15} />
            {t.create}
          </Button>
          <Menu
            align="end"
            trigger={
              <IconButton label={t.more} tooltip={false} disabled={disabled}>
                <Ellipsis size={16} />
              </IconButton>
            }
          >
            <MenuItem onClick={() => setBulk(true)}>{t.bulk}…</MenuItem>
          </Menu>
        </>
      }
      rail={{
        label: category?.label ?? t.create,
        open: Boolean(current),
        onOpenChange: (open) => {
          if (!open) request(null);
        },
        idle: <p className="m-auto text-muted">{t.choose}</p>,
        content: (mode) =>
          current &&
          value && (
            <div data-category-editor className="grid gap-4 p-5 text-body" inert={busy}>
              {mode === 'rail' && (
                <div className="flex items-center justify-between">
                  <strong className="truncate">
                    <bdi>{category?.label ?? t.create}</bdi>
                  </strong>
                  <IconButton label={t.cancel} onClick={() => request(null)}>
                    <X size={16} />
                  </IconButton>
                </div>
              )}
              <div className="mx-auto w-[168px]">
                <Tile value={value} owner={owner(value.owner)} />
              </div>
              <label className="grid gap-1">
                {t.label}
                <TextField
                  dir="auto"
                  maxLength={100}
                  value={value.label}
                  onChange={(event) => change({ label: event.target.value })}
                />
              </label>
              <div role="group" aria-label={t.color} className="grid gap-2">
                {t.color}
                <div className="flex justify-between">
                  {categoryPalette.map((color) => (
                    <button
                      key={color}
                      title={color}
                      aria-label={`${t.color} ${color}`}
                      aria-pressed={value.color.toLowerCase() === color}
                      className="grid size-5 place-items-center rounded-full focus-ring"
                      style={{ backgroundColor: color }}
                      onClick={() => change({ color })}
                    >
                      {value.color.toLowerCase() === color && <Check size={14} />}
                    </button>
                  ))}
                </div>
                <TextField
                  aria-label={t.hex}
                  leading={
                    <span
                      className="size-3 rounded-full"
                      style={{ backgroundColor: validColor(value.color) ? value.color : undefined }}
                    />
                  }
                  dir="ltr"
                  maxLength={7}
                  value={value.color}
                  error={validColor(value.color) ? undefined : t.badColor}
                  onChange={(event) => change({ color: event.target.value.toLowerCase() })}
                />
              </div>
              <Select
                label={t.owner}
                rowLabel={t.owner}
                look="row"
                options={owners.filter(
                  (option) => !option.disabled || option.value === value.owner,
                )}
                value={value.owner}
                disabled={!members.data}
                onChange={(key) => change({ owner: key })}
              />
              {category && (
                <div className="flex items-center justify-between px-2.5">
                  {t.reports}
                  <Switch
                    label={t.reports}
                    checked={!value.ignored}
                    onChange={(included) => change({ ignored: !included })}
                  />
                </div>
              )}
              <label className="grid gap-1">
                {t.rules}
                <textarea
                  aria-label={t.rules}
                  className="resize-y p-2 select-text control-field"
                  rows={4}
                  maxLength={500}
                  dir="auto"
                  value={value.rules}
                  onChange={(event) => change({ rules: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-faint">
                {t.identifier}
                <TextField
                  dir="ltr"
                  aria-label={t.identifier}
                  readOnly={Boolean(category)}
                  maxLength={50}
                  value={value.name}
                  error={value.name && !validName ? t.badName : undefined}
                  onChange={(event) => change({ name: event.target.value })}
                />
              </label>
              {error && (
                <p role="alert" className="text-critical">
                  {error}
                </p>
              )}
              {saved && <p role="status">{t.saved}</p>}
              <div className="flex justify-between">
                {category && (
                  <Button variant="critical" onClick={() => setDeleting(true)}>
                    {t.remove}
                  </Button>
                )}
                <Button
                  className="ms-auto"
                  variant="primary"
                  disabled={busy || !valid}
                  onClick={() => void write(false)}
                >
                  {t.save}
                </Button>
              </div>
            </div>
          ),
      }}
    >
      {members.isError && <LoadFailed onRetry={() => void members.refetch()} />}
      {failed && <Button onClick={() => request(failed)}>{t.resume}</Button>}
      {categories.data ? (
        <div className={grid} data-category-grid>
          {categories.data.length === 0 && <p>{t.empty}</p>}
          {categories.data.map((item) => (
            <button
              key={item.id}
              className="rounded-card focus-ring hover:brightness-95 aria-current:ring-2 aria-current:ring-ink disabled:opacity-50"
              disabled={busy}
              title={item.rules ?? ''}
              aria-label={item.label}
              aria-current={category?.id === item.id ? 'true' : undefined}
              data-excluded={item.ignoredFromStats}
              onClick={() => {
                if (category?.id !== item.id) request(draft(item));
              }}
            >
              <Tile value={fields(item)} owner={owner(fields(item).owner)} />
            </button>
          ))}
        </div>
      ) : categories.isError ? (
        <LoadFailed onRetry={() => void categories.refetch()} />
      ) : (
        <div className={grid}>
          {Array.from({ length: 12 }, (_, index) => (
            <Skeleton key={index} rounded="tile" className="h-[92px]" />
          ))}
        </div>
      )}
      <LeaveGuard
        dirty={Boolean(dirty)}
        title={t.dirty}
        consequence={t.loss}
        confirmLabel={t.discard}
      />
      <ConfirmDialog
        open={next !== undefined}
        onOpenChange={(open) => {
          if (!open) setNext(undefined);
        }}
        title={t.dirty}
        consequence={t.loss}
        confirmLabel={t.discard}
        onConfirm={() => {
          if (next !== undefined) choose(next);
        }}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t.deleteTitle(category?.label ?? '')}
        consequence={t.keep}
        confirmLabel={t.remove}
        busy={busy}
        onConfirm={() => void write(true)}
      />
      {bulk && <Recategorize close={() => setBulk(false)} />}
    </Page>
  );
}

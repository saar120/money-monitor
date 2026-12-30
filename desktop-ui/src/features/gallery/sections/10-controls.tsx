import {
  Calendar,
  Copy,
  Ellipsis,
  ListFilter,
  Pencil,
  Pin,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useId, useState } from 'react';
import { defineText, useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Chip } from '@/ui/Chip';
import { Menu, MenuItem, MenuSection, MenuSeparator } from '@/ui/Menu';
import { Popover } from '@/ui/Popover';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Select, SelectButton, SelectMenu, type Option } from '@/ui/Select';
import { Tooltip, TooltipProvider } from '@/ui/Tooltip';

export const title = 'Controls';

const texts = defineText({
  en: {
    buttons: 'Buttons',
    primary: 'Looks right',
    secondary: 'Filter',
    quiet: 'Cancel',
    critical: 'Remove',
    disabled: 'Disabled',
    busy: 'Save',
    toggleBusy: 'Toggle busy',
    sizeMd: 'Default 30',
    sizeBar: 'Bar 32',
    sizeLg: 'Large 38',
    refresh: 'Sync accounts',
    pin: 'Pin to sidebar',
    more: 'More actions',
    segmented: 'Segmented control',
    calendar: 'Calendar',
    pace: 'Pace',
    light: 'Light',
    dark: 'Dark',
    system: 'System',
    chips: 'Chips',
    needsReview: 'Needs review',
    recurring: 'Recurring',
    resetChips: 'Reset chips',
    selects: 'Selects',
    category: 'Category',
    owner: 'Owner',
    account: 'Account',
    sharedLedger: 'Shared SelectMenu (bare in ledger)',
    menusPopovers: 'Menus, popovers and tooltips',
    actions: 'Actions',
    edit: 'Edit category',
    copyAmount: 'Copy amount',
    deleteItem: 'Delete',
    sectionManage: 'Manage',
    popoverTitle: 'Quick filters',
    popoverBody: 'Adjust view options here.',
    hoverTip: 'Hover or focus for tooltip',
    tooltipLabel: 'Open command palette',
    longMerchant:
      'Super-Long Merchant Name With Eighty Characters For Stress Testing Truncation 01',
  },
  he: {
    buttons: 'כפתורים',
    primary: 'נראה נכון',
    secondary: 'סינון',
    quiet: 'ביטול',
    critical: 'הסרה',
    disabled: 'מושבת',
    busy: 'שמירה',
    toggleBusy: 'מצב טעינה',
    sizeMd: 'רגיל 30',
    sizeBar: 'סרגל 32',
    sizeLg: 'גדול 38',
    refresh: 'סנכרון חשבונות',
    pin: 'נעיצה בסרגל',
    more: 'פעולות נוספות',
    segmented: 'בקר מפוצל',
    calendar: 'לוח שנה',
    pace: 'קצב',
    light: 'בהיר',
    dark: 'כהה',
    system: 'מערכת',
    chips: 'תגיות',
    needsReview: 'לבדיקה',
    recurring: 'קבוע',
    resetChips: 'איפוס תגיות',
    selects: 'רשימות בחירה',
    category: 'קטגוריה',
    owner: 'שיוך',
    account: 'חשבון',
    sharedLedger: 'תפריט משותף בשורות',
    menusPopovers: 'תפריטים, חלוניות ותיאורים',
    actions: 'פעולות',
    edit: 'עריכת קטגוריה',
    copyAmount: 'העתקת סכום',
    deleteItem: 'מחיקה',
    sectionManage: 'ניהול',
    popoverTitle: 'סינון מהיר',
    popoverBody: 'התאמת אפשרויות תצוגה.',
    hoverTip: 'ריחוף או פוקוס לתיאור',
    tooltipLabel: 'פתיחת פקודות',
    longMerchant: 'שם בית עסק ארוך במיוחד לבדיקת קיצור טקסט בגבולות שורה אחת בלי שבירה מיותרת 1234',
  },
});

const colorDot = (color: string) => (
  <span
    aria-hidden
    style={{ backgroundColor: color }}
    className="inline-block size-2 rounded-full"
  />
);

const shortOptions: readonly Option<string>[] = [
  { value: 'together', label: 'Together · משותף' },
  { value: 'noa', label: 'Noa · נעה' },
  { value: 'daniel', label: 'Daniel · דניאל' },
];

const manyCategories: readonly Option<string>[] = [
  { value: 'groceries', label: 'Groceries', icon: colorDot('#22b573') },
  { value: 'dining', label: 'Dining', icon: colorDot('#ff7a45') },
  { value: 'cafe', label: 'Cafe & bar', icon: colorDot('#b47348') },
  { value: 'transport', label: 'Transport', icon: colorDot('#19b5d8') },
  { value: 'fuel', label: 'Fuel', icon: colorDot('#e5484d') },
  { value: 'shopping', label: 'Shopping', icon: colorDot('#f2528d') },
  { value: 'health', label: 'Health', icon: colorDot('#14b8a6') },
  { value: 'subscriptions', label: 'Subscriptions', icon: colorDot('#4f7cff') },
  { value: 'housing', label: 'Housing', icon: colorDot('#6d5ef5') },
  { value: 'utilities', label: 'Utilities', icon: colorDot('#a45cf0') },
  { value: 'travel', label: 'Travel', icon: colorDot('#f5b301') },
  { value: 'education', label: 'Education', icon: colorDot('#4f7cff') },
  { value: 'entertainment', label: 'Entertainment', icon: colorDot('#ff8fc4') },
  { value: 'gifts', label: 'Gifts', icon: colorDot('#22b573') },
  { value: 'insurance', label: 'Insurance', icon: colorDot('#8a9099') },
  { value: 'other', label: 'Other', icon: colorDot('#8a9099') },
];

export default function ControlsSection() {
  const text = useText(texts);
  const [busy, setBusy] = useState(true);
  const [view, setView] = useState<'calendar' | 'pace'>('calendar');
  const [appearance, setAppearance] = useState<'light' | 'dark' | 'system'>('system');
  const [reviewOnly, setReviewOnly] = useState(true);
  const [recurringOnly, setRecurringOnly] = useState(false);
  const [activeFilters, setActiveFilters] = useState(['dining', 'long']);
  const [owner, setOwner] = useState('together');
  const [category, setCategory] = useState('dining');
  const [rowCategories, setRowCategories] = useState<Record<string, string>>({
    wolt: 'dining',
    shufersal: 'groceries',
    long: 'shopping',
  });
  const sharedMenuId = useId();
  const [sharedMenu, setSharedMenu] = useState<{
    rowKey: string;
    anchor: HTMLButtonElement;
    open: boolean;
  } | null>(null);

  const labelFor = (val: string) => manyCategories.find((item) => item.value === val)?.label ?? val;
  const iconFor = (val: string) => manyCategories.find((item) => item.value === val)?.icon;

  return (
    <TooltipProvider>
      <div className="grid gap-8">
        <div className="grid gap-3">
          <h3 className="text-small font-medium text-muted">{text.buttons}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" keys="↵">
              {text.primary}
            </Button>
            <Button variant="secondary">
              <ListFilter size={14} aria-hidden />
              {text.secondary}
            </Button>
            <Button variant="quiet">{text.quiet}</Button>
            <Button variant="critical">{text.critical}</Button>
            <Button variant="primary" busy={busy}>
              {text.busy}
            </Button>
            <Button variant="quiet" onClick={() => setBusy((prev) => !prev)}>
              {text.toggleBusy}
            </Button>
            <Button variant="secondary" disabled>
              {text.disabled}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="md">
              {text.sizeMd}
            </Button>
            <Button variant="secondary" size="bar">
              {text.sizeBar}
            </Button>
            <Button variant="primary" size="lg">
              {text.sizeLg}
            </Button>
            <span className="mx-1 h-4 w-px bg-line" aria-hidden />
            <IconButton label={text.refresh} keys="⌘⇧S">
              <RefreshCw size={15} aria-hidden />
            </IconButton>
            <IconButton label={text.pin} variant="secondary">
              <Pin size={15} aria-hidden />
            </IconButton>
            <IconButton label={text.more} size="bar">
              <Ellipsis size={15} aria-hidden />
            </IconButton>
          </div>
        </div>

        <div className="grid gap-3">
          <h3 className="text-small font-medium text-muted">{text.segmented}</h3>
          <div className="flex flex-wrap items-center gap-4">
            <SegmentedControl
              label={text.segmented}
              value={view}
              onChange={setView}
              options={[
                {
                  value: 'calendar',
                  label: text.calendar,
                  icon: <Calendar size={14} aria-hidden />,
                },
                { value: 'pace', label: text.pace, icon: <TrendingUp size={14} aria-hidden /> },
              ]}
            />
            <SegmentedControl
              role="radio"
              size="bar"
              label={text.segmented}
              value={appearance}
              onChange={setAppearance}
              options={[
                { value: 'light', label: text.light },
                { value: 'dark', label: text.dark },
                { value: 'system', label: text.system },
              ]}
            />
          </div>
        </div>

        <div className="grid gap-3">
          <h3 className="text-small font-medium text-muted">{text.chips}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Chip
              label={text.needsReview}
              icon={colorDot('#f5a83c')}
              pressed={reviewOnly}
              onPressedChange={setReviewOnly}
            />
            <Chip
              label={text.recurring}
              pressed={recurringOnly}
              onPressedChange={setRecurringOnly}
            />
            {activeFilters.includes('dining') && (
              <Chip
                label={text.category}
                value="Dining"
                icon={colorDot('#ff7a45')}
                onRemove={() =>
                  setActiveFilters((items) => items.filter((item) => item !== 'dining'))
                }
              />
            )}
            {activeFilters.includes('long') && (
              <Chip
                label={text.longMerchant}
                className="max-w-72"
                onRemove={() =>
                  setActiveFilters((items) => items.filter((item) => item !== 'long'))
                }
              />
            )}
            {activeFilters.length < 2 && (
              <Button variant="quiet" onClick={() => setActiveFilters(['dining', 'long'])}>
                {text.resetChips}
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid min-w-0 gap-3">
            <h3 className="text-small font-medium text-muted">{text.selects}</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <Select label={text.owner} value={owner} options={shortOptions} onChange={setOwner} />
              <Select
                label={text.category}
                value={category}
                options={manyCategories}
                onChange={setCategory}
              />
              <Select
                label={text.owner}
                value={owner}
                options={shortOptions}
                onChange={setOwner}
                invalid
              />
              <Select
                label={text.owner}
                value={owner}
                options={shortOptions}
                onChange={setOwner}
                disabled
              />
            </div>
            <div className="grid rounded-tile bg-canvas px-3 py-1.5 shadow-[0_0_0_var(--hair)_var(--line)]">
              <Select
                look="row"
                rowLabel={text.category}
                value={category}
                options={manyCategories}
                onChange={setCategory}
              />
              <Select
                look="row"
                rowLabel={text.owner}
                value={owner}
                options={shortOptions}
                onChange={setOwner}
              />
            </div>
          </div>

          <div className="grid min-w-0 content-start gap-3">
            <h3 className="text-small font-medium text-muted">{text.sharedLedger}</h3>
            <div className="divide-y divide-line overflow-hidden rounded-tile bg-canvas shadow-[0_0_0_var(--hair)_var(--line)]">
              {[
                { key: 'wolt', name: 'Wolt', amount: '−₪148.50' },
                { key: 'shufersal', name: 'שופרסל דיל רמת אביב', amount: '−₪412.60' },
                { key: 'long', name: text.longMerchant, amount: '−₪1,234,567.89' },
              ].map((row) => {
                const current = rowCategories[row.key] ?? 'other';
                return (
                  <div key={row.key} className="flex h-11 min-w-0 items-center gap-3 px-3">
                    <span className="min-w-0 grow truncate font-medium">
                      <bdi>{row.name}</bdi>
                    </span>
                    <SelectButton
                      label={`${text.category}: ${row.name}`}
                      valueLabel={labelFor(current)}
                      icon={iconFor(current)}
                      open={Boolean(sharedMenu?.open && sharedMenu.rowKey === row.key)}
                      listId={`${sharedMenuId}-list`}
                      onOpen={(anchor) => setSharedMenu({ rowKey: row.key, anchor, open: true })}
                      className="w-36 shrink-0"
                    />
                    <span dir="ltr" className="shrink-0 font-[550] tabular-nums">
                      {row.amount}
                    </span>
                  </div>
                );
              })}
            </div>
            <SelectMenu
              id={sharedMenuId}
              open={Boolean(sharedMenu?.open)}
              anchor={sharedMenu?.anchor ?? null}
              value={sharedMenu ? (rowCategories[sharedMenu.rowKey] ?? null) : null}
              options={manyCategories}
              onChange={(next) => {
                if (!sharedMenu) return;
                setRowCategories((prev) => ({ ...prev, [sharedMenu.rowKey]: next }));
              }}
              onClose={() => setSharedMenu((prev) => (prev ? { ...prev, open: false } : null))}
            />
          </div>
        </div>

        <div className="grid gap-3">
          <h3 className="text-small font-medium text-muted">{text.menusPopovers}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Menu
              trigger={
                <Button variant="secondary">
                  <Sparkles size={14} aria-hidden />
                  {text.actions}
                </Button>
              }
            >
              <MenuSection label={text.sectionManage}>
                <MenuItem icon={<Pencil size={14} />} shortcut="C">
                  {text.edit}
                </MenuItem>
                <MenuItem icon={<Copy size={14} />} shortcut="⌘C">
                  {text.copyAmount}
                </MenuItem>
              </MenuSection>
              <MenuSeparator />
              <MenuItem icon={<Trash2 size={14} />} shortcut="⌫" tone="critical">
                {text.deleteItem}
              </MenuItem>
            </Menu>

            <Popover
              title={text.popoverTitle}
              className="grid w-64 gap-2"
              trigger={
                <Button variant="secondary">
                  <SlidersHorizontal size={14} aria-hidden />
                  {text.popoverTitle}
                </Button>
              }
            >
              <p className="text-title text-ink">{text.popoverTitle}</p>
              <p className="text-body text-muted">{text.popoverBody}</p>
            </Popover>

            <Tooltip content={text.tooltipLabel} keys="⌘K">
              <Button variant="quiet">{text.hoverTip}</Button>
            </Tooltip>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}

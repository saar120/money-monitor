import {
  AlertCircle,
  Bell,
  Check,
  CircleCheck,
  Compass,
  FlaskConical,
  House,
  KeyRound,
  Landmark,
  MessageCircle,
  Receipt,
  RefreshCw,
  Repeat2,
  Search,
  Settings,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { CategoryMark } from '@/domain/CategoryMark';
import { InstitutionMark } from '@/domain/InstitutionMark';
import { MerchantMark } from '@/domain/MerchantMark';
import { defineText, useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Name } from '@/ui/Name';
import { PageLight } from '@/ui/PageLight';
import { TextField } from '@/ui/TextField';
import { Tooltip, TooltipProvider } from '@/ui/Tooltip';

export const title = 'Window and sidebar';

const texts = defineText({
  en: {
    macActive: 'macOS active',
    macInactive: 'macOS inactive (data-window="inactive")',
    windows: 'Windows 11 (44px bar, accent pill, flush panel)',
    rail: 'Icon rail (< 940px)',
    syncStates: 'Sync dock states & sample data strip',
    search: 'Search',
    home: 'Home',
    activity: 'Activity',
    review: 'Review',
    explore: 'Explore',
    advisor: 'Advisor',
    budgets: 'Budgets',
    subscriptions: 'Subscriptions',
    netWorth: 'Net worth',
    accounts: 'Accounts',
    pinned: 'Pinned',
    alerts: 'Alerts',
    settings: 'Settings',
    groceries: 'Groceries',
    wolt: 'Wolt',
    hapoalim: 'Hapoalim',
    mon: 'Mon',
    syncedAgo: 'Synced 2h ago',
    syncingCard: 'Syncing Isracard',
    twoOfFive: '2 of 5',
    needsCode: 'Isracard needs a code',
    enterCode: 'Enter code',
    finishedNew: '14 new',
    twoFailed: '2 accounts failed',
    sampleData: 'Sample data',
    exit: 'Exit',
    primaryAction: 'New budget',
    codeTitle: 'Enter verification code',
    codeAccount: 'Code for Isracard',
    codeLabel: 'Verification code',
    cancel: 'Cancel',
    submit: 'Submit',
    rings: 'Budget ring states (normal, alert, over)',
  },
  he: {
    macActive: 'macOS פעיל',
    macInactive: 'macOS לא פעיל (data-window="inactive")',
    windows: 'Windows 11 (סרגל 44px, הדגשת מערכת, לוח צמוד)',
    rail: 'סרגל סמלים (< 940px)',
    syncStates: 'מצבי סנכרון ורצועת נתונים לדוגמה',
    search: 'חיפוש',
    home: 'בית',
    activity: 'פעילות',
    review: 'בדיקה',
    explore: 'סקירה',
    advisor: 'יועץ',
    budgets: 'תקציבים',
    subscriptions: 'מנויים',
    netWorth: 'שווי נקי',
    accounts: 'חשבונות',
    pinned: 'מוצמד',
    alerts: 'התראות',
    settings: 'הגדרות',
    groceries: 'מצרכים',
    wolt: 'Wolt',
    hapoalim: 'הפועלים',
    mon: 'יום ב׳',
    syncedAgo: 'סונכרן לפני 2 שע׳',
    syncingCard: 'מסנכרן את ישראכרט',
    twoOfFive: '2 מתוך 5',
    needsCode: 'נדרש קוד עבור ישראכרט',
    enterCode: 'הזנת קוד',
    finishedNew: '14 חדשות',
    twoFailed: '2 חשבונות נכשלו',
    sampleData: 'נתונים לדוגמה',
    exit: 'יציאה',
    primaryAction: 'תקציב חדש',
    codeTitle: 'הזנת קוד אימות',
    codeAccount: 'קוד עבור ישראכרט',
    codeLabel: 'קוד אימות',
    cancel: 'ביטול',
    submit: 'שליחה',
    rings: 'מצבי טבעת תקציב (רגיל, אזהרה, חריגה)',
  },
});

const RING_R = 6.6;
const RING_C = 2 * Math.PI * RING_R;

function DemoRing({
  percent,
  tone,
}: {
  percent: number;
  tone: 'default' | 'warning' | 'critical';
}) {
  const share = Math.max(0, Math.min(1, percent / 100));
  const stroke =
    tone === 'critical' ? 'var(--critical)' : tone === 'warning' ? 'var(--warning)' : 'var(--ink)';
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <circle cx="9" cy="9" r={RING_R} fill="none" stroke="var(--line)" strokeWidth="2.8" />
      <circle
        cx="9"
        cy="9"
        r={RING_R}
        fill="none"
        stroke={stroke}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeDasharray={`${(RING_C * share).toFixed(2)} ${RING_C.toFixed(2)}`}
        transform="rotate(-90 9 9)"
      />
    </svg>
  );
}

function WindowMock({
  platform,
  inactive = false,
  onEnterCode,
}: {
  platform: 'mac' | 'windows';
  inactive?: boolean;
  onEnterCode: () => void;
}) {
  const text = useText(texts);
  const [activeId, setActiveId] = useState('home');

  const group1 = [
    { id: 'home', label: text.home, icon: House },
    { id: 'activity', label: text.activity, icon: Receipt },
    { id: 'review', label: text.review, icon: CircleCheck, count: 2 },
    { id: 'explore', label: text.explore, icon: Compass },
    { id: 'advisor', label: text.advisor, icon: MessageCircle },
  ];
  const group2 = [
    { id: 'budgets', label: text.budgets, icon: Wallet, ring: 77 },
    { id: 'subscriptions', label: text.subscriptions, icon: Repeat2, sub: true },
    { id: 'net-worth', label: text.netWorth, icon: TrendingUp },
    { id: 'accounts', label: text.accounts, icon: Landmark },
  ];

  const isWin = platform === 'windows';

  return (
    <div
      data-platform={platform}
      data-window={inactive ? 'inactive' : undefined}
      className="flex h-[680px] w-full flex-col overflow-hidden rounded-[12px] border border-line bg-frame shadow-object"
    >
      {isWin && (
        <div className="shell-chrome flex h-[44px] w-full shrink-0 items-center pe-[120px] ps-3">
          <div className="flex flex-1 items-center gap-2">
            <img
              src="/favicon-32x32.png"
              alt=""
              width={16}
              height={16}
              className="size-4 rounded-[3px]"
            />
            <span data-shell-dim="" className="text-small font-[500] text-ink">
              Money Monitor
            </span>
          </div>
          <div className="flex h-8 w-[240px] items-center gap-2 rounded-control bg-fill px-2.5 text-small text-muted">
            <Search size={15} strokeWidth={1.75} aria-hidden />
            <span data-shell-dim="">{text.search}</span>
            <kbd dir="ltr" className="ms-auto font-sans text-micro text-faint">
              Ctrl+K
            </kbd>
          </div>
          <div className="flex-1" />
        </div>
      )}

      <div className="flex min-h-0 grow">
        <div className="shell-chrome flex w-[216px] shrink-0 flex-col px-[10px] pb-[10px]">
          {!isWin && (
            <>
              <div className="flex h-[46px] items-center gap-2 ps-[10px]">
                <span
                  className={cn('size-3 rounded-full', inactive ? 'bg-line' : 'bg-[#ff5f57]')}
                />
                <span
                  className={cn('size-3 rounded-full', inactive ? 'bg-line' : 'bg-[#febc2e]')}
                />
                <span
                  className={cn('size-3 rounded-full', inactive ? 'bg-line' : 'bg-[#28c840]')}
                />
              </div>
              <div className="mb-2.5 flex h-8 items-center gap-2.5 rounded-control bg-fill px-[10px] text-body text-muted">
                <Search size={16} strokeWidth={1.75} aria-hidden />
                <span data-shell-dim="">{text.search}</span>
                <kbd dir="ltr" className="ms-auto font-sans text-micro text-faint">
                  ⌘K
                </kbd>
              </div>
            </>
          )}

          <div className={cn('flex grow flex-col overflow-y-auto', isWin && 'pt-2')}>
            <div className="flex flex-col gap-0.5">
              {group1.map((item) => {
                const Icon = item.icon;
                const active = activeId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setActiveId(item.id)}
                    className={cn(
                      'relative flex h-(--shell-nav-h) shrink-0 items-center gap-[9px] rounded-item ps-[10px] pe-[8px] text-start text-body',
                      active
                        ? 'bg-(--shell-current-bg) font-[550] text-ink'
                        : 'text-muted hover:bg-hover hover:text-ink',
                    )}
                  >
                    {active && isWin && (
                      <span
                        className={cn(
                          'absolute start-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full',
                          inactive ? 'bg-faint' : 'bg-accent',
                        )}
                      />
                    )}
                    <Icon size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
                    <span data-shell-dim="" className="truncate">
                      {item.label}
                    </span>
                    {item.count && (
                      <span className="ms-auto inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-ink px-[5px] text-[11px] font-[600] leading-[17px] text-on-ink tabular-nums">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-col gap-0.5">
              {group2.map((item) => {
                const Icon = item.icon;
                const active = activeId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setActiveId(item.id)}
                    className={cn(
                      'relative flex h-(--shell-nav-h) shrink-0 items-center gap-[9px] rounded-item ps-[10px] pe-[8px] text-start text-body',
                      active
                        ? 'bg-(--shell-current-bg) font-[550] text-ink'
                        : 'text-muted hover:bg-hover hover:text-ink',
                    )}
                  >
                    {active && isWin && (
                      <span
                        className={cn(
                          'absolute start-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full',
                          inactive ? 'bg-faint' : 'bg-accent',
                        )}
                      />
                    )}
                    <Icon size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
                    <span data-shell-dim="" className="truncate">
                      {item.label}
                    </span>
                    {item.ring !== undefined && (
                      <span className="ms-auto">
                        <DemoRing percent={item.ring} tone="default" />
                      </span>
                    )}
                    {item.sub && (
                      <span className="ms-auto flex items-center gap-1.5 text-small font-[500] text-muted">
                        <span>{text.mon}</span>
                        <MerchantMark description="Figma" size={20} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-col gap-0.5">
              <p
                data-shell-dim=""
                className="flex h-6 items-center px-[10px] text-micro text-faint"
              >
                {text.pinned}
              </p>
              <div className="flex h-(--shell-nav-h) items-center gap-2.5 rounded-item px-[10px] text-body text-muted">
                <CategoryMark category="groceries" color="#22b573" size={20} />
                <Name data-shell-dim="">{text.groceries}</Name>
              </div>
              <div className="flex h-(--shell-nav-h) items-center gap-2.5 rounded-item px-[10px] text-body text-muted">
                <MerchantMark
                  description="Wolt"
                  category="dining"
                  categoryColor="#ff7a45"
                  size={20}
                />
                <Name data-shell-dim="">{text.wolt}</Name>
              </div>
              <div className="flex h-(--shell-nav-h) items-center gap-2.5 rounded-item px-[10px] text-body text-muted">
                <InstitutionMark companyId="hapoalim" size={20} />
                <Name data-shell-dim="" className="grow">
                  {text.hapoalim}
                </Name>
                <span dir="ltr" className="text-small text-faint tabular-nums">
                  ₪41,230
                </span>
              </div>
            </div>

            <div className="min-h-2 grow" />

            <div className="flex flex-col gap-0.5 pb-1">
              <div className="flex h-(--shell-nav-h) items-center gap-2.5 rounded-item px-[10px] text-body text-muted">
                <Bell size={16} strokeWidth={1.75} aria-hidden />
                <span data-shell-dim="">{text.alerts}</span>
              </div>
              <div className="flex h-(--shell-nav-h) items-center gap-2.5 rounded-item px-[10px] text-body text-muted">
                <Settings size={16} strokeWidth={1.75} aria-hidden />
                <span data-shell-dim="">{text.settings}</span>
              </div>
            </div>
          </div>

          <div className="mt-1 flex min-h-[60px] flex-col justify-between rounded-[12px] bg-fill px-[10px] py-[9px]">
            <div className="flex items-center gap-2.5">
              <InstitutionMark companyId="isracard" size={20} />
              <span className="truncate text-small font-[550] text-ink">{text.syncingCard}</span>
              <span className="ms-auto shrink-0 text-small text-muted tabular-nums">
                {text.twoOfFive}
              </span>
            </div>
            <div className="h-[3px] w-full overflow-hidden rounded-[2px] bg-line">
              <div
                className="h-full w-full origin-left rounded-[2px] bg-ink rtl:origin-right"
                style={{ transform: 'scaleX(0.42)' }}
              />
            </div>
          </div>
        </div>

        <div className="shell-panel relative flex min-w-0 grow flex-col">
          <PageLight first="#4f7cff" second="#ff8fc4" />
          <div className="relative z-10 flex h-[52px] items-center justify-between px-6">
            <span className="text-title text-ink">December 2026</span>
            <Button variant="primary" size="bar" onClick={onEnterCode}>
              {text.primaryAction}
            </Button>
          </div>
          <div className="relative z-10 px-6 pt-2">
            <p className="text-small text-muted">Left in budgets</p>
            <p dir="ltr" className="text-figure-lg text-ink tabular-nums">
              ₪3,548.96
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function WindowSection() {
  const text = useText(texts);
  const [codeOpen, setCodeOpen] = useState(false);
  const [otp, setOtp] = useState('');

  return (
    <div className="grid gap-10">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="grid gap-2">
          <h3 className="text-small font-medium text-muted">{text.macActive}</h3>
          <WindowMock platform="mac" onEnterCode={() => setCodeOpen(true)} />
        </div>
        <div className="grid gap-2">
          <h3 className="text-small font-medium text-muted">{text.macInactive}</h3>
          <WindowMock platform="mac" inactive onEnterCode={() => setCodeOpen(true)} />
        </div>
      </div>

      <div className="grid gap-2">
        <h3 className="text-small font-medium text-muted">{text.windows}</h3>
        <WindowMock platform="windows" onEnterCode={() => setCodeOpen(true)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
        <div className="grid gap-2">
          <h3 className="text-small font-medium text-muted">{text.rail}</h3>
          <TooltipProvider delay={200}>
            <div className="flex w-[60px] flex-col items-center gap-1 rounded-[12px] border border-line bg-frame p-2.5">
              <Tooltip content={text.search} keys="⌘K" side="inline-end">
                <button
                  type="button"
                  aria-label={text.search}
                  className="mb-1 flex h-8 w-full items-center justify-center rounded-control bg-fill text-muted hover:bg-press hover:text-ink"
                >
                  <Search size={16} strokeWidth={1.75} aria-hidden />
                </button>
              </Tooltip>
              <Tooltip content={text.home} keys="⌘1" side="inline-end">
                <button
                  type="button"
                  aria-label={text.home}
                  className="flex h-[33px] w-full items-center justify-center rounded-item bg-selected text-ink"
                >
                  <House size={16} strokeWidth={1.75} aria-hidden />
                </button>
              </Tooltip>
              <Tooltip content={`${text.review}, 2`} keys="⌘3" side="inline-end">
                <button
                  type="button"
                  aria-label={`${text.review}, 2`}
                  className="relative flex h-[33px] w-full items-center justify-center rounded-item text-muted hover:bg-hover hover:text-ink"
                >
                  <CircleCheck size={16} strokeWidth={1.75} aria-hidden />
                  <span className="absolute top-0.5 end-0.5 inline-flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-ink px-1 text-[10px] font-[600] leading-[15px] text-on-ink tabular-nums">
                    2
                  </span>
                </button>
              </Tooltip>
              <Tooltip content={`${text.budgets}, 92%`} keys="⌘6" side="inline-end">
                <button
                  type="button"
                  aria-label={`${text.budgets}, 92%`}
                  className="relative flex h-[33px] w-full items-center justify-center rounded-item text-muted hover:bg-hover hover:text-ink"
                >
                  <Wallet size={16} strokeWidth={1.75} aria-hidden />
                  <span className="absolute top-1.5 end-1.5 size-1.5 rounded-full bg-warning" />
                </button>
              </Tooltip>
              <div className="my-1 w-6 border-t border-line" />
              <Tooltip content={text.groceries} side="inline-end">
                <span className="flex h-[33px] w-full items-center justify-center">
                  <CategoryMark category="groceries" color="#22b573" size={20} />
                </span>
              </Tooltip>
              <Tooltip content={text.wolt} side="inline-end">
                <span className="flex h-[33px] w-full items-center justify-center">
                  <MerchantMark
                    description="Wolt"
                    category="dining"
                    categoryColor="#ff7a45"
                    size={20}
                  />
                </span>
              </Tooltip>
            </div>
          </TooltipProvider>
        </div>

        <div className="grid content-start gap-6">
          <div className="grid gap-3">
            <h3 className="text-small font-medium text-muted">{text.syncStates}</h3>
            <div className="grid max-w-[680px] gap-3 sm:grid-cols-2">
              <div className="rounded-[12px] border border-line bg-frame p-2.5">
                <div className="flex h-[33px] items-center gap-2.5 rounded-item px-2.5 text-small text-muted">
                  <RefreshCw size={15} strokeWidth={1.75} aria-hidden />
                  <span className="truncate">{text.syncedAgo}</span>
                </div>
              </div>

              <div className="rounded-[12px] border border-line bg-frame p-2.5">
                <div className="flex min-h-[60px] flex-col justify-between rounded-[12px] bg-fill px-[10px] py-[9px]">
                  <div className="flex items-center gap-2.5">
                    <InstitutionMark companyId="isracard" size={20} />
                    <span className="truncate text-small font-[550] text-ink">
                      {text.syncingCard}
                    </span>
                    <span className="ms-auto text-small text-muted tabular-nums">
                      {text.twoOfFive}
                    </span>
                    <X size={13} aria-hidden className="text-muted" />
                  </div>
                  <div className="h-[3px] w-full overflow-hidden rounded-[2px] bg-line">
                    <div
                      className="h-full w-full origin-left rounded-[2px] bg-ink rtl:origin-right"
                      style={{ transform: 'scaleX(0.42)' }}
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-[12px] border border-line bg-frame p-2.5">
                <div className="flex flex-col gap-2 rounded-[12px] bg-warning/14 px-[10px] py-[9px] text-ink">
                  <div className="flex items-center gap-2">
                    <KeyRound size={15} strokeWidth={1.9} aria-hidden className="text-warning" />
                    <span className="truncate text-small font-[550]">{text.needsCode}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCodeOpen(true)}
                    className="h-7 w-full rounded-small bg-ink px-2.5 text-small font-[550] text-on-ink press-scale focus-ring"
                  >
                    {text.enterCode}
                  </button>
                </div>
              </div>

              <div className="grid gap-2 rounded-[12px] border border-line bg-frame p-2.5">
                <div className="flex h-[33px] items-center gap-2.5 rounded-item px-2.5 text-small font-[550] text-ink">
                  <Check size={15} strokeWidth={2} aria-hidden className="text-positive" />
                  <span>{text.finishedNew}</span>
                </div>
                <div className="flex h-[33px] items-center gap-2.5 rounded-item bg-critical/10 px-2.5 text-small font-[550] text-ink">
                  <AlertCircle size={15} strokeWidth={1.9} aria-hidden className="text-critical" />
                  <span>{text.twoFailed}</span>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-item bg-warning/16 px-2.5 py-1.5 text-small text-ink">
                  <span className="flex items-center gap-1.5 font-[500]">
                    <FlaskConical
                      size={14}
                      strokeWidth={1.9}
                      aria-hidden
                      className="text-warning"
                    />
                    <span>{text.sampleData}</span>
                  </span>
                  <span className="font-[600]">{text.exit}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-2">
            <h3 className="text-small font-medium text-muted">{text.rings}</h3>
            <div className="flex items-center gap-5">
              <span className="inline-flex items-center gap-2 text-small text-muted">
                <DemoRing percent={62} tone="default" /> 62%
              </span>
              <span className="inline-flex items-center gap-2 text-small text-muted">
                <DemoRing percent={86} tone="warning" /> 86%
              </span>
              <span className="inline-flex items-center gap-2 text-small text-muted">
                <DemoRing percent={100} tone="critical" /> 114%
              </span>
            </div>
          </div>
        </div>
      </div>

      <Dialog
        open={codeOpen}
        onOpenChange={setCodeOpen}
        size="400"
        title={text.codeTitle}
        description={text.codeAccount}
        footer={
          <>
            <Button variant="quiet" onClick={() => setCodeOpen(false)}>
              {text.cancel}
            </Button>
            <Button
              variant="primary"
              disabled={otp.trim().length === 0}
              onClick={() => {
                setOtp('');
                setCodeOpen(false);
              }}
            >
              {text.submit}
            </Button>
          </>
        }
      >
        <div className="py-1">
          <TextField
            dir="ltr"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={20}
            aria-label={text.codeLabel}
            value={otp}
            onChange={(event) => setOtp(event.target.value)}
            className="h-12 text-center text-figure-md tracking-[0.14em] tabular-nums"
          />
        </div>
      </Dialog>
    </div>
  );
}

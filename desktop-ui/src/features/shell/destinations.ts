import { APP_DESTINATIONS, type AppDestination } from '@shared/desktop-bridge';
import { linkOptions, type LinkProps } from '@tanstack/react-router';
import {
  Activity,
  Bell,
  CircleCheck,
  Compass,
  House,
  Landmark,
  type LucideIcon,
  MessageCircle,
  Receipt,
  Repeat2,
  Settings,
  Tag,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { defineText } from '@/i18n/text';

export const destinationTexts = defineText({
  en: {
    home: 'Home',
    activity: 'Activity',
    review: 'Review',
    explore: 'Explore',
    advisor: 'Advisor',
    budgets: 'Budgets',
    subscriptions: 'Subscriptions',
    netWorth: 'Net worth',
    accounts: 'Accounts',
    categories: 'Categories',
    alerts: 'Alerts',
    sync: 'Account sync',
    settings: 'Settings',
    navigation: 'Main navigation',
  },
  he: {
    home: 'בית',
    activity: 'פעילות',
    review: 'בדיקה',
    explore: 'סקירה',
    advisor: 'יועץ',
    budgets: 'תקציבים',
    subscriptions: 'מנויים',
    netWorth: 'שווי נקי',
    accounts: 'חשבונות',
    categories: 'קטגוריות',
    alerts: 'התראות',
    sync: 'סנכרון חשבונות',
    settings: 'הגדרות',
    navigation: 'ניווט ראשי',
  },
});

export type DestinationTextKey = Exclude<keyof typeof destinationTexts.en, 'navigation'>;

export interface SidebarDestination {
  readonly id: AppDestination | 'alerts' | 'settings';
  readonly to: NonNullable<LinkProps['to']>;
  readonly name: DestinationTextKey;
  readonly icon: LucideIcon;
  readonly shortcut?: string;
}

const byId: Record<
  AppDestination,
  {
    readonly to: SidebarDestination['to'];
    readonly name: DestinationTextKey;
    readonly icon: LucideIcon;
  }
> = {
  home: { ...linkOptions({ to: '/' }), name: 'home', icon: House },
  activity: { ...linkOptions({ to: '/transactions' }), name: 'activity', icon: Receipt },
  review: { ...linkOptions({ to: '/insights' }), name: 'review', icon: CircleCheck },
  explore: { ...linkOptions({ to: '/explore' }), name: 'explore', icon: Compass },
  advisor: { ...linkOptions({ to: '/chat' }), name: 'advisor', icon: MessageCircle },
  budgets: { ...linkOptions({ to: '/budgets' }), name: 'budgets', icon: Wallet },
  subscriptions: {
    ...linkOptions({ to: '/recurring-payments' }),
    name: 'subscriptions',
    icon: Repeat2,
  },
  'net-worth': { ...linkOptions({ to: '/net-worth' }), name: 'netWorth', icon: TrendingUp },
  accounts: { ...linkOptions({ to: '/accounts' }), name: 'accounts', icon: Landmark },
};

/**
 * The nine main sidebar pages in one order shared with shortcuts 1..9 and the native Go menu.
 */
export const numberedDestinations: readonly SidebarDestination[] = APP_DESTINATIONS.map(
  (id, index) => ({
    id,
    ...byId[id],
    shortcut: String(index + 1),
  }),
);

/** First group: Home, Activity, Review, Explore, Advisor. */
export const primaryDestinations: readonly SidebarDestination[] = numberedDestinations.slice(0, 5);

/** Second group: Budgets, Subscriptions, Net worth, Accounts. */
export const moneyDestinations: readonly SidebarDestination[] = numberedDestinations.slice(5);

/** Footer destinations above the sync dock. */
export const footerDestinations: readonly SidebarDestination[] = [
  { id: 'alerts', ...linkOptions({ to: '/alerts' }), name: 'alerts', icon: Bell },
  {
    id: 'settings',
    ...linkOptions({ to: '/settings' }),
    name: 'settings',
    icon: Settings,
    shortcut: ',',
  },
];

/** Where the shell's native menu items lead. */
export const menuDestinations: Record<AppDestination, SidebarDestination['to']> = {
  home: byId.home.to,
  activity: byId.activity.to,
  review: byId.review.to,
  explore: byId.explore.to,
  advisor: byId.advisor.to,
  budgets: byId.budgets.to,
  subscriptions: byId.subscriptions.to,
  'net-worth': byId['net-worth'].to,
  accounts: byId.accounts.to,
};

/** Route helper for active highlight matching, including `/cash-flow` under Explore. */
export function isDestinationActive(pathname: string, to: string): boolean {
  if (to === '/') return pathname === '/';
  if (to === '/explore' && (pathname === '/cash-flow' || pathname.startsWith('/cash-flow/'))) {
    return true;
  }
  return pathname === to || pathname.startsWith(`${to}/`);
}

// Kept for ComingPage while Categories and Sync routes are still placeholders.
export const extraDestinationIcons: Record<'categories' | 'sync', LucideIcon> = {
  categories: Tag,
  sync: Activity,
};

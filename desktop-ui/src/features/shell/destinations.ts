import type { AppDestination } from '@shared/desktop-bridge';
import { linkOptions } from '@tanstack/react-router';
import {
  Activity,
  Bell,
  Building2,
  CircleCheck,
  Compass,
  House,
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
    explore: 'Explore',
    advisor: 'Advisor',
    review: 'Review',
    budgets: 'Budgets',
    subscriptions: 'Subscriptions',
    netWorth: 'Net worth',
    accounts: 'Accounts',
    categories: 'Categories',
    alerts: 'Alerts',
    sync: 'Account sync',
    settings: 'Settings',
    navigation: 'Main navigation',
    planning: 'Planning',
    manage: 'Manage',
  },
  he: {
    home: 'בית',
    activity: 'פעילות',
    explore: 'סקירה',
    advisor: 'יועץ',
    review: 'בדיקה',
    budgets: 'תקציבים',
    subscriptions: 'מנויים',
    netWorth: 'שווי נקי',
    accounts: 'חשבונות',
    categories: 'קטגוריות',
    alerts: 'התראות',
    sync: 'סנכרון חשבונות',
    settings: 'הגדרות',
    navigation: 'ניווט ראשי',
    planning: 'תכנון',
    manage: 'ניהול',
  },
});

/** The sidebar, in order. A destination with a `shortcut` opens with Command or Control and it. */
export const primary = [
  { ...linkOptions({ to: '/' }), name: 'home', icon: House, shortcut: '1' },
  { ...linkOptions({ to: '/transactions' }), name: 'activity', icon: Receipt, shortcut: '2' },
  { ...linkOptions({ to: '/explore' }), name: 'explore', icon: Compass, shortcut: '3' },
  { ...linkOptions({ to: '/chat' }), name: 'advisor', icon: MessageCircle, shortcut: '4' },
] as const;

export const planning = [
  { ...linkOptions({ to: '/insights' }), name: 'review', icon: CircleCheck },
  { ...linkOptions({ to: '/budgets' }), name: 'budgets', icon: Wallet },
  { ...linkOptions({ to: '/recurring-payments' }), name: 'subscriptions', icon: Repeat2 },
  { ...linkOptions({ to: '/net-worth' }), name: 'netWorth', icon: TrendingUp },
] as const;

export const management = [
  { ...linkOptions({ to: '/accounts' }), name: 'accounts', icon: Building2 },
  { ...linkOptions({ to: '/categories' }), name: 'categories', icon: Tag },
  { ...linkOptions({ to: '/alerts' }), name: 'alerts', icon: Bell },
  { ...linkOptions({ to: '/scraping' }), name: 'sync', icon: Activity },
] as const;

export const settings = {
  ...linkOptions({ to: '/settings' }),
  name: 'settings',
  icon: Settings,
  shortcut: ',',
} as const;

/** Where the shell's native menu items lead. */
export const menuDestinations = {
  home: '/',
  activity: '/transactions',
  explore: '/explore',
  advisor: '/chat',
  review: '/insights',
  budgets: '/budgets',
  subscriptions: '/recurring-payments',
  'net-worth': '/net-worth',
  accounts: '/accounts',
} as const satisfies Record<AppDestination, string>;

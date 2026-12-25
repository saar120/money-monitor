import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Our own scale names, so `text-money text-ink` keeps both the size and the colour.
const merge = extendTailwindMerge({ extend: { theme: { text: ['money'], ease: ['snap'] } } });

/** Joins class names; a later Tailwind class wins over an earlier one of the same kind. */
export function cn(...classes: ClassValue[]): string {
  return merge(clsx(classes));
}

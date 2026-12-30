import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Our own scale names, so `text-figure-sm text-ink` keeps both the size and the colour.
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        ...['micro', 'small', 'body', 'title', 'heading'],
        ...['figure-sm', 'figure-md', 'figure-lg', 'figure-hero'],
      ],
      radius: ['small', 'item', 'control', 'popup', 'card', 'tile', 'object'],
      shadow: ['object', 'popup', 'panel', 'sticker'],
    },
  },
});

/** Joins class names; a later Tailwind class wins over an earlier one of the same kind. */
export function cn(...classes: ClassValue[]): string {
  return merge(clsx(classes));
}

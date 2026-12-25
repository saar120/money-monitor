import type { Page } from '@playwright/test';
import type { Destination, ShellDriver } from './contract/shell.ts';

/** The address of each destination. Both UIs keep them. */
export const addresses: Record<Destination, string> = {
  home: '/',
  activity: '/transactions',
  explore: '/explore',
  advisor: '/chat',
  review: '/insights',
  budgets: '/budgets',
  subscriptions: '/recurring-payments',
  'net-worth': '/net-worth',
  accounts: '/accounts',
  categories: '/categories',
  alerts: '/alerts',
  sync: '/scraping',
  settings: '/settings',
};

/** What can be asked of any web page, whichever UI drew it. */
export function documentDriver(page: Page) {
  return {
    location: () => new URL(page.url()),
    async back() {
      await page.goBack();
    },
    async reload() {
      await page.reload();
    },
    async press(...keys) {
      for (const key of keys) await page.keyboard.press(key);
    },
    type: (text) => page.keyboard.type(text),
    focused: () =>
      page.evaluate(() => {
        const element = document.activeElement;
        if (!element || element === document.body) return '';
        const labelledBy = element
          .getAttribute('aria-labelledby')
          ?.split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ')
          .trim();
        const label = (element as HTMLInputElement).labels?.[0];
        let labelled = '';
        if (label) {
          const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!element.contains(node)) labelled += `${node.textContent ?? ''} `;
          }
        }
        const name =
          element.getAttribute('aria-label') ??
          (labelledBy || undefined) ??
          (labelled.trim() || undefined) ??
          element.textContent ??
          '';
        return name.replace(/\s+/g, ' ').trim();
      }),
    focusInDialog: () =>
      page.evaluate(() =>
        Boolean(document.activeElement?.closest('[role="dialog"], [role="alertdialog"]')),
      ),
    unnamedControls: () =>
      page.evaluate(() => {
        const selector = [
          'button',
          'a[href]',
          'input:not([type="hidden"])',
          'textarea',
          'select',
          '[role="button"]',
          '[role="link"]',
          '[role="textbox"]',
          '[role="searchbox"]',
          '[role="combobox"]',
          '[role="listbox"]',
          '[role="spinbutton"]',
          '[role="switch"]',
          '[role="checkbox"]',
          '[role="radio"]',
          '[role="slider"]',
        ].join(', ');

        function isHidden(el: Element): boolean {
          if (el.getClientRects().length === 0) return true;
          if (el.closest('[aria-hidden="true"], [inert], [hidden]')) return true;
          const style = getComputedStyle(el);
          return style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0';
        }

        function textFromIds(ids: string | null): string {
          if (!ids) return '';
          return ids
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent ?? '')
            .join(' ')
            .trim();
        }

        function labelText(el: Element): string {
          const labels = (el as HTMLInputElement).labels;
          const label = labels?.[0] ?? el.closest('label');
          if (!label) return '';
          let text = '';
          const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!el.contains(node)) text += `${node.textContent ?? ''} `;
          }
          return text.trim();
        }

        function visibleText(el: Element): string {
          let text = '';
          const walker = document.createTreeWalker(
            el,
            NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
          );
          const skip = new Set<Node>();
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            let skipped = false;
            for (
              let parent = node.parentNode;
              parent && parent !== el;
              parent = parent.parentNode
            ) {
              if (skip.has(parent)) {
                skipped = true;
                break;
              }
            }
            if (skipped) continue;
            if (node.nodeType === Node.ELEMENT_NODE) {
              const child = node as Element;
              if (child.getAttribute('aria-hidden') === 'true') {
                skip.add(child);
                continue;
              }
              const alt = child.getAttribute('alt') ?? child.getAttribute('aria-label');
              if (alt) text += `${alt} `;
            } else {
              text += `${node.textContent ?? ''} `;
            }
          }
          return text.trim();
        }

        function accessibleName(el: Element): string {
          const by = textFromIds(el.getAttribute('aria-labelledby'));
          if (by) return by;
          const aria = (el.getAttribute('aria-label') ?? '').trim();
          if (aria) return aria;
          const lbl = labelText(el);
          if (lbl) return lbl;
          const tag = el.tagName.toLowerCase();
          const role = el.getAttribute('role');
          if (tag === 'input') {
            const type = (el.getAttribute('type') ?? 'text').toLowerCase();
            if (type === 'button' || type === 'submit' || type === 'reset') {
              const value = (el.getAttribute('value') ?? '').trim();
              if (value) return value;
            }
          }
          const isField =
            (tag === 'input' &&
              !['button', 'submit', 'reset'].includes(
                (el.getAttribute('type') ?? 'text').toLowerCase(),
              )) ||
            tag === 'textarea' ||
            tag === 'select' ||
            [
              'textbox',
              'searchbox',
              'combobox',
              'listbox',
              'spinbutton',
              'switch',
              'checkbox',
              'radio',
              'slider',
            ].includes(role ?? '');
          if (!isField) {
            const content = visibleText(el);
            if (content) return content;
          }
          return (el.getAttribute('title') ?? '').trim();
        }

        const results: string[] = [];
        for (const el of document.querySelectorAll(selector)) {
          const role = el.getAttribute('role');
          if (role === 'presentation' || role === 'none') continue;
          if (isHidden(el)) continue;
          if (!accessibleName(el).replace(/\s+/g, ' ').trim()) {
            const tag = el.tagName.toLowerCase();
            const cls = el.getAttribute('class')
              ? `.${el.getAttribute('class')!.trim().split(/\s+/).slice(0, 2).join('.')}`
              : '';
            const r = role ? `[role=${role}]` : '';
            results.push(`${tag}${r}${cls}`);
          }
        }
        return results;
      }),
    overflows: () =>
      page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        const main = document.querySelector('main');
        return scrollWidth > clientWidth || (main ? main.scrollWidth > main.clientWidth : false);
      }),
    direction: () => page.evaluate(() => (document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr')),
    theme: () =>
      page.evaluate(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')),
  } satisfies Partial<ShellDriver>;
}

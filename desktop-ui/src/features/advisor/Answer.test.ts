import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Markdown } from './Markdown';
it('renders ledger cells and only external web links', () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      text: '[bad](javascript:alert(1)) [good](https://example.com)\n\n<script>bad()</script>\n\n|Category|Amount|\n|---|---:|\n|Food|₪20|',
    }),
  );
  expect(html).not.toMatch(/javascript:|<script/);
  expect(html).toContain('href="https://example.com"');
  expect(html).toContain('text-align:right');
  expect(html).toContain('₪20');
});

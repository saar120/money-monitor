import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarLayout, phoneMarkSize } from './calendar-layout.ts';
import { formatFigureParts } from './tokens.ts';

test('calendarLayout computes exact weeks and centres for 4-, 5-, and 6-week months', () => {
  // February 2026 starts on Sunday with 28 days -> exactly 4 weeks.
  const feb = calendarLayout({ month: '2026-02', width: 386, height: 402 });
  assert.equal(feb.weeks, 4);
  assert.equal(feb.daysInMonth, 28);
  assert.equal(feb.cells.length, 28);
  assert.equal(feb.days.get(1)?.weekday, 0);
  assert.equal(feb.days.get(28)?.row, 3);

  // September 2026 starts on Tuesday (weekday 2) with 30 days -> 5 weeks.
  const sep = calendarLayout({ month: '2026-09', width: 386, height: 402 });
  assert.equal(sep.weeks, 5);
  assert.equal(sep.days.size, 30);
  assert.equal(sep.cells[0]?.inMonth, false);
  assert.equal(sep.cells[0]?.monthOffset, -1);
  assert.equal(sep.cells[0]?.day, 30);
  assert.equal(sep.days.get(1)?.weekday, 2);
  assert.equal(sep.days.get(1)?.column, 2);

  // August 2026 starts on Saturday (weekday 6) with 31 days -> 6 weeks.
  const aug = calendarLayout({ month: '2026-08', width: 386, height: 402 });
  assert.equal(aug.weeks, 6);
  assert.equal(aug.cells.length, 42);
  assert.equal(aug.days.get(31)?.row, 5);
});

test('calendarLayout mirrors columns and x centres in RTL without changing y', () => {
  const ltr = calendarLayout({ month: '2026-09', width: 386, height: 402, direction: 'ltr' });
  const rtl = calendarLayout({ month: '2026-09', width: 386, height: 402, direction: 'rtl' });

  for (let d = 1; d <= 30; d++) {
    const a = ltr.days.get(d)!;
    const b = rtl.days.get(d)!;
    assert.equal(b.column, 6 - a.column);
    assert.ok(Math.abs(a.x + b.x - 386) < 0.001);
    assert.equal(a.y, b.y);
  }
  assert.equal(rtl.weekdays[0]?.column, 6);
  assert.equal(rtl.weekdays[6]?.column, 0);
});

test('phoneMarkSize scales monotonically within 29..44 points', () => {
  assert.equal(phoneMarkSize(1), 29);
  assert.equal(phoneMarkSize(20), 29);
  const mid = phoneMarkSize(400);
  assert.ok(mid > 29 && mid < 44);
  assert.equal(phoneMarkSize(50000), 44);
});

test('formatFigureParts splits sign, narrow currency symbol, grouped integer, and decimals', () => {
  const pos = formatFigureParts(3548.96, 'ILS');
  assert.deepEqual(pos, {
    sign: '',
    symbol: '₪',
    integer: '3,548',
    decimals: '.96',
    text: '₪3,548.96',
    digitCount: 6,
  });

  const neg = formatFigureParts(-522.5, 'ILS');
  assert.equal(neg.sign, '−');
  assert.equal(neg.text, '−₪522.50');

  const whole = formatFigureParts(253.8, 'ILS', { decimals: 0 });
  assert.equal(whole.integer, '254');
  assert.equal(whole.decimals, '');
  assert.equal(whole.text, '₪254');

  const usd = formatFigureParts(-22.5, 'USD');
  assert.equal(usd.symbol, '$');
  assert.equal(usd.text, '−$22.50');
});

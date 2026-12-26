import { expect, it } from 'vitest';
import { masked, wallet, movements } from './model';
const bank = { accountType: 'bank', isActive: true, balance: 0.1, nextCharge: null };
const card = {
  ...bank,
  accountType: 'credit_card',
  nextCharge: { date: '2026-10-02', amount: 12 },
};
it('sums only known active banks and requires a bill for every active card', () => {
  expect(wallet([])).toMatchObject({ bank: null, payment: null });
  expect(wallet([{ ...bank, balance: null }]).bank).toBeNull();
  expect(
    wallet([bank, { ...bank, balance: 0.2 }, card, { ...card, nextCharge: null }]),
  ).toMatchObject({ bank: 0.3, payment: null });
  expect(
    wallet([
      bank,
      card,
      { ...card, nextCharge: { date: '2026-10-01', amount: -13 } },
      { ...card, isActive: false },
    ]),
  ).toMatchObject({ bank: 0.1, payment: { date: '2026-10-01', amount: 1 } });
  expect(wallet(Array.from({ length: 14 }, () => bank)).bank).toBe(1.4);
  expect(wallet([bank]).payment).toBeNull();
});
it('keeps only the last four digits', () => {
  expect(masked('123-456789')).toBe('•••• 6789');
  expect(masked(null)).toBe('');
});
it('does not invent movements for a single record', () => {
  expect(movements([{ date: '2026-09-01', balance: 40 }], []).size).toBe(0);
});

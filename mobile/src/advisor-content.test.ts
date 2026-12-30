import assert from 'node:assert/strict';
import test from 'node:test';
import { advisorBlocks, chatsByDay, inlineParts, isHebrewText } from './advisor-content.ts';

test('preserves prose around multiple data and comparison tables', () => {
  assert.deepEqual(
    advisorBlocks(
      'Summary\n\n| Category | Spent |\n| --- | ---: |\n| Food | ₪420 |\n\n| Feature | A | B |\n| --- | :---: | ---: |\n| Included | ✓ | — |\n\nDone.',
    ),
    [
      { kind: 'text', text: 'Summary' },
      { kind: 'table', headers: ['Category', 'Spent'], rows: [['Food', '₪420']] },
      { kind: 'table', headers: ['Feature', 'A', 'B'], rows: [['Included', '✓', '—']] },
      { kind: 'text', text: 'Done.' },
    ],
  );
  assert.deepEqual(advisorBlocks('A | B\n| --- |'), [{ kind: 'text', text: 'A | B\n| --- |' }]);
  assert.deepEqual(advisorBlocks('| קטגוריה | הוצאה |\n| --- | ---: |\n| דיור | ₪7,200 |'), [
    { kind: 'table', headers: ['קטגוריה', 'הוצאה'], rows: [['דיור', '₪7,200']] },
  ]);
  assert.equal(isHebrewText('₪7,200 דיור'), true);
  assert.equal(isHebrewText('Spent at רמי לוי'), false);
});

test('marks amounts, bold and code inside a reply line', () => {
  assert.deepEqual(
    inlineParts('You spent ₪2,850 on **Housing** in 2026, `rent` 45.50 ₪.').filter(
      (part) => part.kind !== 'plain',
    ),
    [
      { kind: 'amount', text: '₪2,850' },
      { kind: 'bold', text: 'Housing' },
      { kind: 'code', text: 'rent' },
      { kind: 'amount', text: '45.50 ₪' },
    ],
  );
});

test('groups past chats by calendar day', () => {
  const at = (day: number, hour: number) => ({
    updatedAt: new Date(2026, 11, day, hour).toISOString(),
  });
  assert.deepEqual(
    chatsByDay([at(26, 0), at(25, 23), at(2, 12)], new Date(2026, 11, 26, 9)).map(
      (group) => group.key,
    ),
    ['today', 'yesterday', 'advisorEarlier'],
  );
});

// © OpenStreetMap contributors. The separate directory is distributed under ODbL 1.0.
import directory from './merchants.json' with { type: 'json' };
import { normalize } from './local.js';
import type { Evidence } from './decisions.js';

const merchants = new Map<string, string>();
for (const [category, names] of Object.entries(directory)) {
  for (const name of names) merchants.set(name, category);
}

// Learn words such as "פיצה" from independent directory entries, once at startup.
const clues = new Map<string, string>();
{
  const counts = new Map<string, Map<string, number>>();
  for (const [name, category] of merchants) {
    for (const word of new Set(name.split(' '))) {
      if (word.length < 4) continue;
      const votes = counts.get(word) ?? new Map<string, number>();
      votes.set(category, (votes.get(category) ?? 0) + 1);
      counts.set(word, votes);
    }
  }
  for (const [word, votes] of counts) {
    const total = [...votes.values()].reduce((a, b) => a + b);
    for (const [category, count] of votes)
      if (count >= 6 && count >= total * 0.95) clues.set(word, category);
  }
}
function wordMatch(name: string) {
  const matches = new Set(name.split(' ').flatMap((word) => clues.get(word) ?? []));
  if (matches.size === 1) return [...matches][0];
}

// Generic directory words (e.g. “service”) are useful only as review hints.
const specific =
  /^(?:פיצה|פלאפל|הפלאפל|שווארמה|חומוס|מסעדת|סושי|פירות|אטליז|מכולת|מינימרקט|סופרמרקט|כושר|מוסך|צמיגי|אופטיקה|רהיטי|רהיטים|pizza|sushi|burger|falafel|shawarma|restaurant|fitness|pharmacy|grocery|supermarket|butcher|furniture|optics|dentist|cinema)$/u;
const brands: [RegExp, string][] = [
  [
    /^(?:שופרסל|רמי לוי שיווק|יוחננוף|אושר עד|ויקטורי סופרמרקט|קרפור|carrefour|shufersal)(?: |$)/u,
    'groceries',
  ],
  [
    /^(?:netflix|spotify|disney plus|youtube premium|icloud|apple music|openai chatgpt|chatgpt subscription|anthropic claude)(?: |$)/u,
    'subscriptions',
  ],
  [/^(?:פנגו|סלופארק|pango|cellopark)(?: |$)/u, 'parking'],
  [/^(?:רכבת ישראל|רב קו אונליין|rav kav online|moovit)(?: |$)/u, 'public-transport'],
  [/^(?:איקאה|ikea)(?: |$)/u, 'house-expenses'],
  [/^(?:מקדונלדס|מקדונלד ס|mcdonalds|burger king|דומינוס פיצה|פיצה האט)(?: |$)/u, 'restaurants'],
  [/^(?:סופר פארם|super pharm|מכבי פארם|כללית בית מרקחת)(?: |$)/u, 'health'],
  [/^(?:zara|h m|uniqlo|asos|shein)(?: |$)/u, 'clothing'],
];
function lookup(name: string) {
  const words = name.replace(/ (?:בע מ|בעמ|ltd|inc)$/u, '').split(' ');
  // Permit branch suffixes only after a distinctive prefix.
  for (let cut = 0; cut <= Math.min(3, words.length - 1); cut++) {
    const key = words.slice(0, words.length - cut).join(' ');
    if (cut && (!key.includes(' ') || key.length < 6)) break;
    const match = merchants.get(key);
    if (match) return match;
  }
}

function sector(row: Evidence) {
  if (!row.meta) return;
  try {
    const label = JSON.parse(row.meta)?.bankCategory;
    if (typeof label === 'string' && label.trim()) return row.accountId + '|' + normalize(label);
  } catch {
    /* Legacy imports can have non-JSON metadata. */
  }
}

export function merchantClassifier(history: Evidence[], included: Set<string>) {
  // One vote per distinct description prevents a single recurring purchase dominating a sector.
  const sectors = new Map<string, Map<string, string | null>>();
  for (const row of history) {
    const key = sector(row);
    if (!key || row.chargedAmount >= 0 || !row.category) continue;
    const names = sectors.get(key) ?? new Map<string, string | null>();
    const name = normalize(row.description);
    names.set(name, names.has(name) && names.get(name) !== row.category ? null : row.category);
    sectors.set(key, names);
  }
  return (row: Evidence) => {
    const name = normalize(row.description);
    const brand = brands.find(([pattern]) => pattern.test(name))?.[1];
    if (brand && included.has(brand)) return { category: brand, method: 'brand' as const };
    const exact = lookup(name);
    const clue = exact ? undefined : wordMatch(name);
    const listed =
      exact ??
      (name.split(' ').some((word) => specific.test(word) && clues.has(word)) ? clue : undefined);
    const names = sectors.get(sector(row) ?? '');
    const votes = new Map<string, number>();
    for (const category of names?.values() ?? []) {
      if (category && category !== 'other') votes.set(category, (votes.get(category) ?? 0) + 1);
    }
    const [likely, count] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [];
    const share = count / (names?.size || 1);
    if (
      listed &&
      !['cafe-bar', 'shopping'].includes(listed) &&
      included.has(listed) &&
      (!likely || likely === listed || share < 0.65 || count < 4)
    )
      return { category: listed, method: exact ? ('directory' as const) : ('keyword' as const) };
    if (!listed && count >= 6 && share >= 0.9 && included.has(likely))
      return { category: likely, method: 'issuer' as const };
    const suggestions = [
      ...new Set([exact, likely, clue].filter((c): c is string => !!c && included.has(c))),
    ];
    return { suggestions };
  };
}

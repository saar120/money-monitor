export type AdvisorBlock =
  { kind: 'text'; text: string } | { kind: 'table'; headers: string[]; rows: string[][] };

/** Use the first strong letter so an English sentence mentioning a Hebrew merchant stays LTR. */
export function isHebrewText(text: string | null | undefined): boolean {
  if (typeof text !== 'string') return false;
  const first = text.match(/[A-Za-z\u0590-\u05FF]/)?.[0];
  return first ? /[\u0590-\u05FF]/.test(first) : false;
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

/** Keep prose intact while turning complete Markdown tables into native rows. */
export function advisorBlocks(content: string): AdvisorBlock[] {
  const lines = content.split('\n');
  const blocks: AdvisorBlock[] = [];
  let prose: string[] = [];
  const flush = () => {
    const text = prose.join('\n').trim();
    if (text) blocks.push({ kind: 'text', text });
    prose = [];
  };

  for (let index = 0; index < lines.length; index++) {
    const headers = cells(lines[index]);
    const divider = cells(lines[index + 1] ?? '');
    if (
      !lines[index].includes('|') ||
      headers.length < 2 ||
      divider.length !== headers.length ||
      !divider.every((cell) => /^:?-{3,}:?$/.test(cell))
    ) {
      prose.push(lines[index]);
      continue;
    }

    flush();
    index++;
    const rows: string[][] = [];
    while (index + 1 < lines.length && lines[index + 1].includes('|')) {
      const row = cells(lines[index + 1]);
      if (row.length !== headers.length) break;
      rows.push(row);
      index++;
    }
    blocks.push({ kind: 'table', headers, rows });
  }
  flush();
  return blocks;
}

export type InlinePart = { kind: 'plain' | 'bold' | 'code' | 'amount'; text: string };

// A number with a currency sign on either side; Hebrew formatting puts direction marks between.
const AMOUNT =
  /[\u200e\u200f]?[+\-−]?(?:[₪$€£][\u200e\u200f]?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?[\u200e\u200f]?[₪$€£])/;
const INLINE = new RegExp(`(\\*\\*[^*\\n]+\\*\\*|\`[^\`\\n]+\`|${AMOUNT.source})`, 'g');

/** Splits a line of a reply into plain words, bold, code and amounts. */
export function inlineParts(text: string): InlinePart[] {
  return text
    .split(INLINE)
    .map((part, index): InlinePart => {
      // `split` puts every match at an odd index.
      if (!(index % 2)) return { kind: 'plain', text: part };
      if (part.startsWith('**')) return { kind: 'bold', text: part.slice(2, -2) };
      if (part.startsWith('`')) return { kind: 'code', text: part.slice(1, -1) };
      return { kind: 'amount', text: part };
    })
    .filter((part) => part.text);
}

/** Past chats by the phone's calendar day, keeping their order. Empty groups are left out. */
export function chatsByDay<T extends { updatedAt: string }>(chats: T[], now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  const groups = [
    { key: 'today' as const, chats: [] as T[] },
    { key: 'yesterday' as const, chats: [] as T[] },
    { key: 'advisorEarlier' as const, chats: [] as T[] },
  ];
  for (const chat of chats) {
    const at = new Date(chat.updatedAt).getTime();
    groups[at >= today ? 0 : at >= yesterday ? 1 : 2].chats.push(chat);
  }
  return groups.filter((group) => group.chats.length);
}

/**
 * Pure formatting and caret-preservation logic for `MoneyInput`.
 * Keeps grouping commas updated as the user types while preserving cursor position.
 */

export interface MoneyDraftResult {
  text: string;
  caret: number;
  value: number | null;
}

const isSignificant = (char: string, allowNegative: boolean) =>
  (char >= '0' && char <= '9') || char === '.' || (allowNegative && char === '-');

/** Formats raw input text with thousands separators and computes the exact next caret offset. */
export function formatMoneyDraft(
  raw: string,
  selectionStart: number,
  options: { allowNegative?: boolean; maxDecimals?: number } = {},
): MoneyDraftResult {
  const { allowNegative = false, maxDecimals = 2 } = options;

  let negative = false;
  let seenDot = false;
  let intDigits = '';
  let decDigits = '';
  let caretTokens = 0;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    const beforeCaret = i < selectionStart;

    if (ch === '-' && allowNegative && !negative && intDigits === '' && !seenDot) {
      negative = true;
      if (beforeCaret) caretTokens++;
      continue;
    }

    if (ch >= '0' && ch <= '9') {
      if (!seenDot) {
        intDigits += ch;
        if (beforeCaret) caretTokens++;
      } else if (decDigits.length < maxDecimals) {
        decDigits += ch;
        if (beforeCaret) caretTokens++;
      }
      continue;
    }

    if (ch === '.' && !seenDot && maxDecimals > 0) {
      seenDot = true;
      if (beforeCaret) caretTokens++;
    }
  }

  // Strip redundant leading zeros (e.g. `005` -> `5`, `00.` -> `0.`) while keeping caret accurate.
  if (intDigits.length > 1) {
    const trimmed = intDigits.replace(/^0+(?=\d)/, '');
    const removed = intDigits.length - trimmed.length;
    if (removed > 0) {
      const signOffset = negative ? 1 : 0;
      const digitsBeforeCaret = Math.max(0, caretTokens - signOffset);
      caretTokens -= Math.min(removed, digitsBeforeCaret);
      intDigits = trimmed;
    }
  }

  // Leading `.` becomes `0.` so the formatted text is always valid.
  if (seenDot && intDigits === '') {
    intDigits = '0';
    const signOffset = negative ? 1 : 0;
    if (caretTokens > signOffset) caretTokens++;
  }

  const groupedInt = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const text = `${negative ? '-' : ''}${groupedInt}${seenDot ? `.${decDigits}` : ''}`;

  let caret = 0;
  let seen = 0;
  while (caret < text.length && seen < caretTokens) {
    if (isSignificant(text[caret]!, allowNegative)) seen++;
    caret++;
  }

  return {
    text,
    caret,
    value: parseMoneyDraft(text),
  };
}

/** Parses a formatted money string into a finite number, or `null` when empty/incomplete. */
export function parseMoneyDraft(text: string): number | null {
  const cleaned = text.replace(/,/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === '-.') return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Formats an external numeric value for display inside the money input. */
export function formatMoneyValue(value: number | null, maxDecimals = 2): string {
  if (value === null || !Number.isFinite(value)) return '';
  const negative = value < 0;
  const fixed = Math.abs(value).toFixed(maxDecimals);
  const [intPart = '0', decPart = ''] = fixed.split('.');
  const trimmedDec = decPart.replace(/0+$/, '');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${grouped}${trimmedDec ? `.${trimmedDec}` : ''}`;
}

import * as z from 'zod/mini';

/**
 * Building blocks for `validateSearch`. Each accepts the text in an address and its own output,
 * and falls back quietly: a broken bookmark opens the page without that filter.
 * `zod/mini`, because full Zod runs `new Function`, which the CSP forbids.
 */

export const text = z.catch(z._default(z.string(), ''), '');

export const month = z.catch(
  z.optional(z.string().check(z.regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/))),
  undefined,
);

export const date = z.catch(z.optional(z.iso.date()), undefined);

/** A positive whole number, such as a record's id. */
export const id = z.catch(
  z.optional(z.coerce.number<number>().check(z.int(), z.positive())),
  undefined,
);

/** Whose money: everyone (absent), `shared`, `unassigned`, or `member:<id>`. */
export const owner = z.catch(
  z.optional(z.string().check(z.regex(/^(shared|unassigned|member:[1-9]\d*)$/))),
  undefined,
);

export function oneOf<const T extends string>(...values: [T, ...T[]]) {
  return z.catch(z.optional(z.enum(values)), undefined);
}

/** What Home and every page of Explore keep in their address. */
export const monthAndOwner = z.object({ month, owner });
export type MonthAndOwner = z.output<typeof monthAndOwner>;

/** Banks write the shekel both ways. */
export const SHEKEL_CURRENCIES = ['ILS', '₪'] as const;

/** Only shekels belong in a shekel total. Other currencies are never added to it as they are. */
export const isShekel = (currency: string): boolean =>
  SHEKEL_CURRENCIES.some((shekel) => shekel === currency);

export const canonicalCurrency = (currency: string): string =>
  isShekel(currency) ? 'ILS' : currency;

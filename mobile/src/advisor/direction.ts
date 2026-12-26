import { I18nManager } from 'react-native';

export function rowDirection(rtl: boolean): 'row' | 'row-reverse' {
  return rtl === I18nManager.isRTL ? 'row' : 'row-reverse';
}

/** Text alignment follows the app's native direction; messages can use either language. */
export function textAlignment(rtl: boolean): 'left' | 'right' {
  return rtl === I18nManager.isRTL ? 'left' : 'right';
}

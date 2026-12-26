import { storedChoice } from '@/lib/stored-choice';

export type HomeBoardView = 'calendar' | 'pace';

/** Remembered on this computer so Home opens in the view the person last chose. */
export const homeBoardViewChoice = storedChoice<HomeBoardView>(
  'money-monitor:home-board-view',
  ['calendar', 'pace'],
  'calendar',
);

export function useHomeBoardView(): HomeBoardView {
  return homeBoardViewChoice.useValue();
}

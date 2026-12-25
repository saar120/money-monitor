/** How every popup looks and moves: menus, selects and popovers share one surface. */
export const popupClass = [
  'origin-(--transform-origin) rounded-popup border border-line bg-raised shadow-popup outline-none',
  'transition-[opacity,scale] duration-150 ease-out motion-reduce:transition-none',
  'data-starting-style:scale-95 data-starting-style:opacity-0',
  'data-ending-style:scale-95 data-ending-style:opacity-0',
].join(' ');

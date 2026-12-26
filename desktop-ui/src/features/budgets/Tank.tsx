import type { CSSProperties, ReactNode } from 'react';
import { CategoryMark } from '@/domain/CategoryMark';
import './tank.css';

export interface Look {
  category: string;
  color: string;
  label: string;
}
export function Tank({
  look,
  ratio,
  index = 0,
  instant = false,
  children,
}: {
  look: Look;
  ratio: number;
  index?: number;
  instant?: boolean;
  children?: ReactNode;
}) {
  return (
    <span
      className="relative block h-full overflow-hidden rounded-tile squircle bg-fill"
      style={
        {
          '--k': look.color,
          '--level': Math.min(1, ratio),
          '--delay': `${index * 20}ms`,
        } as CSSProperties
      }
    >
      <span
        className="budget-fill absolute inset-0 origin-bottom"
        data-instant={instant || undefined}
      />
      <span className="budget-surface absolute inset-0" data-instant={instant || undefined} />
      {ratio > 1 && (
        <span
          className="budget-over absolute inset-x-0 top-0 min-h-3"
          style={{ height: `${(1 - 1 / ratio) * 100}%` }}
        />
      )}
      <span className="absolute start-3 bottom-3 z-1 flex">
        <CategoryMark {...look} size={30} />
      </span>
      {children}
    </span>
  );
}

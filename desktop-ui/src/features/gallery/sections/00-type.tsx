export const title = 'Type and colour';

const sizes = [
  ['text-figure-hero', '₪12,590'],
  ['text-figure-lg', '−₪148.50'],
  ['text-figure-md', '₪8,590.00'],
  ['text-figure-sm', '₪34,700.00'],
  ['text-heading', 'Where it went · לאן הלך הכסף'],
  ['text-title', 'December 2026 · דצמבר 2026'],
  ['text-body', 'שופרסל דיל · Groceries'],
  ['text-small', 'Wednesday 16 December'],
  ['text-micro', '1 8 15 22 31'],
] as const;

const surfaces = ['bg-frame', 'bg-canvas', 'bg-raised', 'bg-fill', 'bg-hover', 'bg-selected'];
const inks = ['ink', 'muted', 'faint', 'ghost', 'accent', 'positive', 'warning', 'critical'];
const inkClass: Record<string, string> = {
  ink: 'text-ink',
  muted: 'text-muted',
  faint: 'text-faint',
  ghost: 'text-ghost',
  accent: 'text-accent',
  positive: 'text-positive',
  warning: 'text-warning',
  critical: 'text-critical',
};

export default function TypeSection() {
  return (
    <>
      <div className="grid gap-2">
        {sizes.map(([size, sample]) => (
          <p key={size} className={`${size} font-display tabular-nums`}>
            <bdi>{sample}</bdi>
          </p>
        ))}
      </div>
      <div className="grid grid-cols-6 gap-3">
        {surfaces.map((surface) => (
          <div key={surface} className={`grid gap-1 rounded-tile p-4 shadow-panel ${surface}`}>
            <span className="text-micro">{surface}</span>
            {inks.map((ink) => (
              <span key={ink} className={inkClass[ink]}>
                {ink}
              </span>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

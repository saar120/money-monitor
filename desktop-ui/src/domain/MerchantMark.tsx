import { brandMark, merchantInitial, merchantTone } from '@shared/brand-marks';
import { merchantName } from '@/lib/merchant';

/** A bundled logo or an initial. Never fetched: that would reveal where the person shops. */
export function MerchantMark({ description }: { description: string }) {
  const name = merchantName(description).toLocaleLowerCase();
  const brand = brandMark(name);
  return (
    <span
      aria-hidden
      data-tone={brand ? undefined : merchantTone(name)}
      className="grid size-7 shrink-0 place-items-center rounded-popup bg-fill font-semibold"
      style={brand && { background: brand.color, color: brand.glyph }}
    >
      {brand ? (
        <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
          <path d={brand.path} />
        </svg>
      ) : (
        merchantInitial(name)
      )}
    </span>
  );
}

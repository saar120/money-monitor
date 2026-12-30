import { CategoryMark } from '@/domain/CategoryMark';
import { InstitutionMark } from '@/domain/InstitutionMark';
import { MerchantMark } from '@/domain/MerchantMark';
import { MarkFan } from '@/ui/Mark';

export const title = 'Marks';

const sizes = [20, 28, 32, 38, 52, 68] as const;

const brands = [
  'Spotify',
  'Netflix',
  'Apple iCloud',
  'Figma',
  'Claude',
  'Dropbox',
  'Notion',
  'Google One',
];

const categories = [
  { category: 'housing', color: '#4f7cff' },
  { category: 'groceries', color: '#22b573' },
  { category: 'dining', color: '#ff7a45' },
  { category: 'shopping', color: '#f2528d' },
  { category: 'utilities', color: '#f5b301' },
  { category: 'health', color: '#14b8a6' },
  { category: 'cafe', color: '#b47448' },
  { category: 'fuel', color: '#e5484d' },
  { category: 'travel', color: '#6d5ef5' },
  { category: 'custom-kids', label: 'Kids', color: '#ff8fc4' },
];

const institutions = [
  'hapoalim',
  'leumi',
  'discount',
  'mizrahi',
  'oneZero',
  'isracard',
  'amex',
  'max',
  'visaCal',
];

export default function MarksSection() {
  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <h3 className="text-title">Sizes (flat)</h3>
        <div className="flex flex-wrap items-end gap-4">
          {sizes.map((size) => (
            <div key={size} className="grid justify-items-center gap-1.5">
              <MerchantMark description="Spotify" size={size} />
              <span className="text-micro text-muted">{size}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-3">
        <h3 className="text-title">Merchant order: brand, category pictogram, letter</h3>
        <div className="flex flex-wrap items-center gap-3">
          {brands.map((brand) => (
            <MerchantMark key={brand} description={brand} size={38} />
          ))}
          <MerchantMark
            description="שופרסל דיל"
            category="groceries"
            categoryColor="#22b573"
            size={38}
          />
          <MerchantMark
            description="קפה לנדוור"
            category="cafe"
            categoryColor="#b47448"
            size={38}
          />
          <MerchantMark
            description="חברת החשמל"
            category="utilities"
            categoryColor="#f5b301"
            size={38}
          />
          <MerchantMark description="דנה כהן" size={38} />
          <MerchantMark description="Acme Bakery" size={38} />
          <MerchantMark description="מאפיית הבוקר" size={38} />
        </div>
      </div>

      <div className="grid gap-3">
        <h3 className="text-title">Stickers, alternating tilt, raised, ghost, and fans</h3>
        <div className="flex flex-wrap items-center gap-6 rounded-object bg-canvas px-6 py-5 shadow-panel">
          {categories.slice(0, 6).map((item, index) => (
            <CategoryMark
              key={item.category}
              category={item.category}
              label={item.label}
              color={item.color}
              size={38}
              sticker
              interactive
              index={index}
            />
          ))}
          <MerchantMark description="Apple" size={38} sticker interactive index={0} />
          <MerchantMark description="Figma" size={38} sticker raised index={1} />
          <MerchantMark description="Netflix" size={38} sticker ghost index={0} />
          <MarkFan>
            <MerchantMark description="Notion" size={32} sticker />
            <CategoryMark category="health" color="#14b8a6" size={32} sticker />
          </MarkFan>
          <MarkFan>
            <InstitutionMark companyId="hapoalim" size={38} sticker />
            <InstitutionMark companyId="isracard" size={38} sticker />
            <InstitutionMark companyId="leumi" size={38} sticker />
          </MarkFan>
        </div>
      </div>

      <div className="grid gap-3">
        <h3 className="text-title">Categories and light/dark colour clamping</h3>
        <div className="flex flex-wrap items-center gap-3">
          {categories.map((item) => (
            <CategoryMark
              key={item.category}
              category={item.category}
              label={item.label}
              color={item.color}
              size={32}
            />
          ))}
          <CategoryMark category="groceries" color="#0d1117" size={32} />
          <CategoryMark category="groceries" color="#f6f7d4" size={32} />
        </div>
      </div>

      <div className="grid gap-3">
        <h3 className="text-title">Institutions (banks and cards)</h3>
        <div className="flex flex-wrap items-center gap-3">
          {institutions.map((companyId) => (
            <InstitutionMark key={companyId} companyId={companyId} size={32} />
          ))}
        </div>
      </div>
    </div>
  );
}

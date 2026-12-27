import { Skia } from '@shopify/react-native-skia';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import {
  I18nManager,
  Image,
  StyleSheet,
  useColorScheme,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { brandMark, merchantInitial, type BrandMark } from '../../../src/shared/brand-marks.ts';
import {
  categoryGlyphColor,
  categoryIcon,
  type CategoryIcon,
} from '../../../src/shared/category-icons.ts';
import { Text } from '../LocalizedText';
import { useAppColors } from '../theme';
import { DARK_BRAND_BLACK, NEUTRAL_MARK_BG, solid } from './tokens';

const CATEGORY_SYMBOLS: Record<CategoryIcon, SFSymbol> = {
  bag: 'bag.fill',
  bank: 'building.columns.fill',
  bolt: 'bolt.fill',
  cafe: 'cup.and.saucer.fill',
  car: 'car.fill',
  cart: 'cart.fill',
  clothing: 'tshirt.fill',
  dining: 'fork.knife',
  education: 'graduationcap.fill',
  fitness: 'dumbbell.fill',
  fuel: 'fuelpump.fill',
  gift: 'gift.fill',
  health: 'heart.fill',
  home: 'house.fill',
  parking: 'parkingsign',
  percent: 'percent',
  pet: 'pawprint.fill',
  plane: 'airplane',
  receipt: 'doc.text.fill',
  repeat: 'repeat',
  savings: 'banknote.fill',
  shield: 'shield.fill',
  sofa: 'sofa.fill',
  ticket: 'ticket.fill',
  tools: 'wrench.and.screwdriver.fill',
  transfer: 'arrow.left.arrow.right',
  transit: 'tram.fill',
  wallet: 'creditcard.fill',
};

const GLYPH_PIXELS = 96;
const glyphCache = new Map<string, string | null>();

function brandGlyphUri(brand: BrandMark): string | null {
  const cached = glyphCache.get(brand.path);
  if (cached !== undefined) return cached;
  const surface = Skia.Surface.Make(GLYPH_PIXELS, GLYPH_PIXELS);
  const path = Skia.Path.MakeFromSVGString(brand.path);
  let uri: string | null = null;
  if (surface && path) {
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(Skia.Color(brand.glyph));
    const canvas = surface.getCanvas();
    canvas.scale(GLYPH_PIXELS / 24, GLYPH_PIXELS / 24);
    canvas.drawPath(path, paint);
    surface.flush();
    uri = `data:image/png;base64,${surface.makeImageSnapshot().encodeToBase64()}`;
  }
  glyphCache.set(brand.path, uri);
  return uri;
}

export function resolveMarkColor(
  name: string,
  category: string | null | undefined,
  categoryColor: string | null | undefined,
  isDark: boolean,
): { bg: string; isDarkBlackBrand: boolean } {
  const brand = brandMark(name);
  if (brand) {
    const isBlack =
      brand.color.toLowerCase() === '#000000' || brand.color.toLowerCase() === '#181717';
    return {
      bg: isDark && isBlack ? DARK_BRAND_BLACK : brand.color,
      isDarkBlackBrand: isDark && isBlack,
    };
  }
  const icon = category ? categoryIcon(category) : undefined;
  if (icon && categoryColor) {
    return { bg: solid(categoryColor), isDarkBlackBrand: false };
  }
  if (categoryColor && category && category.toLowerCase() !== 'uncategorized') {
    return { bg: solid(categoryColor), isDarkBlackBrand: false };
  }
  return { bg: NEUTRAL_MARK_BG, isDarkBlackBrand: false };
}

export function categorySymbolName(category: string | null | undefined): SFSymbol | undefined {
  if (!category) return undefined;
  if (category.toLowerCase() === 'income') return 'banknote.fill';
  const icon = categoryIcon(category);
  return icon ? CATEGORY_SYMBOLS[icon] : undefined;
}

export interface MarkProps {
  name: string;
  category?: string | null;
  categoryColor?: string | null;
  size: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Flat squircle mark for lists and tiles.
 * Order: bundled brand logo -> category pictogram on clamped category colour -> white initial on `#68707c`.
 */
export function Mark({ name, category, categoryColor, size, style }: MarkProps) {
  const isDark = useColorScheme() === 'dark';
  const brand = brandMark(name);
  const uri = brand ? brandGlyphUri(brand) : null;
  const { bg, isDarkBlackBrand } = resolveMarkColor(name, category, categoryColor, isDark);
  const symbol = !uri ? categorySymbolName(category) : undefined;
  const glyphColor = symbol ? categoryGlyphColor(bg) : '#FFFFFF';
  const radius = Math.round(size * 0.34);

  return (
    <View
      accessibilityElementsHidden
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: radius,
          borderCurve: 'continuous',
          backgroundColor: bg,
          borderColor: isDarkBlackBrand ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.28)',
          borderWidth: StyleSheet.hairlineWidth,
        },
        style,
      ]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width: size * 0.56, height: size * 0.56 }}
          fadeDuration={0}
        />
      ) : symbol ? (
        <SymbolView name={symbol} size={Math.round(size * 0.5)} tintColor={glyphColor} />
      ) : (
        <Text
          allowFontScaling={false}
          style={{
            color: '#FFFFFF',
            fontSize: Math.round(size * 0.45),
            fontWeight: '600',
          }}
        >
          {merchantInitial(name)}
        </Text>
      )}
    </View>
  );
}

export interface StickerProps extends MarkProps {
  /** Surface behind the sticker, used for the cut-out ring. Defaults to `'raised'` (card). */
  surface?: 'raised' | 'canvas';
  /** Tilt in degrees (e.g. `-5` or `+5`). Automatically mirrored in RTL. */
  tilt?: number;
  /** Coming charges sit at 50% opacity with a cut-out ring and no shadow. */
  ghost?: boolean;
  /** Cut-out ring thickness in points (default 2.5). */
  ringWidth?: number;
  /** Remove drop shadow (e.g. for compact header fan). */
  flat?: boolean;
}

/**
 * Interactive sticker: squircle mark with a cut-out ring in the surface colour, subtle tilt, and
 * tactile elevation (dark soft shadow in light mode, coloured glow in dark mode).
 */
export function Sticker({
  name,
  category,
  categoryColor,
  size,
  surface = 'raised',
  tilt = 0,
  ghost = false,
  ringWidth = 2.5,
  flat = false,
  style,
}: StickerProps) {
  const colors = useAppColors();
  const isDark = useColorScheme() === 'dark';
  const { bg } = resolveMarkColor(name, category, categoryColor, isDark);
  const ringColor = surface === 'canvas' ? colors.canvas : colors.raised;
  const outerRadius = Math.round(size * 0.34 + ringWidth);
  const effectiveTilt = tilt * (I18nManager.isRTL ? -1 : 1);

  const shadowStyle: ViewStyle =
    ghost || flat
      ? {}
      : isDark
        ? {
            shadowColor: bg,
            shadowOffset: { width: 0, height: 7 },
            shadowOpacity: 0.52,
            shadowRadius: 11,
          }
        : {
            shadowColor: '#0e0f12',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.28,
            shadowRadius: 9,
          };

  return (
    <View
      style={[
        styles.stickerRing,
        {
          padding: ringWidth,
          borderRadius: outerRadius,
          borderCurve: 'continuous',
          backgroundColor: ringColor,
          opacity: ghost ? 0.52 : 1,
          transform: effectiveTilt ? [{ rotate: `${effectiveTilt}deg` }] : undefined,
        },
        shadowStyle,
        style,
      ]}
    >
      <Mark name={name} category={category} categoryColor={categoryColor} size={size} />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  stickerRing: {
    alignSelf: 'flex-start',
  },
});

import { Skia } from '@shopify/react-native-skia';
import { Image, StyleSheet, useColorScheme, View } from 'react-native';
import {
  brandMark,
  merchantInitial,
  merchantTone,
  type BrandMark,
} from '../../src/shared/brand-marks.ts';
import { Text } from './LocalizedText';

const tones = {
  light: {
    peach: ['#FCEDDF', '#A2592B'],
    sky: ['#E6EFF9', '#37729A'],
    lavender: ['#EEEAFA', '#7159A8'],
    sage: ['#EAF1E5', '#527347'],
  },
  dark: {
    peach: ['#42352F', '#DBB49A'],
    sky: ['#2D3D49', '#9AC3DD'],
    lavender: ['#3B344D', '#C2AFEA'],
    sage: ['#334034', '#B1C9A4'],
  },
} as const;

const GLYPH_PIXELS = 72;
const glyphs = new Map<string, string | null>();

// Glyphs become ordinary images, so a page full of marks needs no canvas per mark.
function glyphUri(brand: BrandMark): string | null {
  const cached = glyphs.get(brand.path);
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
  glyphs.set(brand.path, uri);
  return uri;
}

export function MerchantMark({ name, size }: { name: string; size: number }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const brand = brandMark(name);
  const uri = brand ? glyphUri(brand) : null;
  const [background, foreground] = tones[scheme][merchantTone(name.toLocaleLowerCase())];
  return (
    <View
      accessibilityElementsHidden
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: size * 0.3,
          backgroundColor: brand && uri ? brand.color : background,
        },
      ]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width: size * 0.58, height: size * 0.58 }}
          fadeDuration={0}
        />
      ) : (
        <Text
          allowFontScaling={false}
          style={{ color: foreground, fontSize: size * 0.46, fontWeight: '600' }}
        >
          {merchantInitial(name)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', justifyContent: 'center' },
});

import { SymbolView, type SFSymbol } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import { merchantInitial } from '../../src/shared/brand-marks.ts';
import {
  categoryGlyphColor,
  categoryIcon,
  type CategoryIcon,
} from '../../src/shared/category-icons.ts';
import { Text } from './LocalizedText';

const symbols: Record<CategoryIcon, SFSymbol> = {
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
  health: 'cross.case.fill',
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

/** The category counterpart of MerchantMark: same tile, filled with the category's colour. */
export function CategoryMark({
  name,
  color,
  size = 36,
}: {
  name: string;
  color: string;
  size?: number;
}) {
  const icon = categoryIcon(name);
  const glyph = categoryGlyphColor(color);
  return (
    <View
      accessibilityElementsHidden
      style={[
        styles.mark,
        { width: size, height: size, borderRadius: size * 0.3, backgroundColor: color },
      ]}
    >
      {icon ? (
        <SymbolView name={symbols[icon]} size={size * 0.5} tintColor={glyph} />
      ) : (
        <Text
          allowFontScaling={false}
          style={{ color: glyph, fontSize: size * 0.46, fontWeight: '600' }}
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

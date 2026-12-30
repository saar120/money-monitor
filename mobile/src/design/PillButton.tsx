import { SymbolView, type SFSymbol } from 'expo-symbols';
import { StyleSheet } from 'react-native';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';
import { ScaleButton } from './GlassButton';

export function PillButton({
  label,
  icon,
  tint,
  ...props
}: {
  label: string;
  icon?: SFSymbol;
  tint?: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const colors = useAppColors();
  const color = tint ?? colors.canvas;
  return (
    <ScaleButton
      {...props}
      accessibilityLabel={label}
      style={[
        styles.button,
        { backgroundColor: tint ? tint + '1f' : colors.ink, minHeight: tint ? 46 : 56 },
      ]}
    >
      {icon ? <SymbolView name={icon} size={17} tintColor={color} /> : null}
      <Text maxFontSizeMultiplier={1.5} style={[styles.text, { color }, !!tint && styles.quiet]}>
        {label}
      </Text>
    </ScaleButton>
  );
}
const styles = StyleSheet.create({
  button: {
    borderRadius: 28,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  text: {
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.18,
    textAlign: 'center',
    flexShrink: 1,
  },
  quiet: { fontSize: 16 },
});

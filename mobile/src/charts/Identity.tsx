import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Sticker, type MarkProps } from '@/design/Mark';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';

/** The sticker and name over a category's or merchant's figure. */
export function Identity({
  children,
  ...mark
}: Omit<MarkProps, 'size' | 'style'> & { children?: ReactNode }) {
  const colors = useAppColors();
  return (
    <View style={styles.identity}>
      <Sticker {...mark} size={64} style={styles.sticker} surface="canvas" tilt={-5} />
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={1.4}
        numberOfLines={2}
        style={[styles.name, { color: colors.ink }]}
      >
        {mark.name}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  identity: { alignItems: 'center', paddingHorizontal: 20, gap: 10 },
  sticker: { alignSelf: 'center' },
  name: { fontSize: 21, lineHeight: 27, fontWeight: '600', textAlign: 'center' },
});

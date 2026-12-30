import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { ScaleButton } from '@/design/GlassButton';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';

/** Emblem, one title, at most one line, then the actions. */
export function StateBody({
  emblem,
  title,
  message,
  children,
}: {
  emblem: ReactNode;
  title: string;
  message?: string | null;
  children?: ReactNode;
}) {
  const colors = useAppColors();
  return (
    <View style={styles.body}>
      {emblem}
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        {title}
      </Text>
      {message ? <Text style={[styles.message, { color: colors.muted }]}>{message}</Text> : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

export function QuietButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useAppColors();
  return (
    <ScaleButton accessibilityLabel={label} onPress={onPress} style={styles.quiet}>
      <Text maxFontSizeMultiplier={1.5} style={[styles.quietLabel, { color: colors.ink }]}>
        {label}
      </Text>
    </ScaleButton>
  );
}

const styles = StyleSheet.create({
  body: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 16 },
  title: {
    marginTop: 24,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  message: { marginTop: 10, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  actions: { width: '100%', maxWidth: 300, marginTop: 28, gap: 4 },
  quiet: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  quietLabel: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
});

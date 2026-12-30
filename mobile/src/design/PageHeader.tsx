import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { I18nManager, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/LocalizedText';
import { t } from '@/localization';
import { useAppColors } from '@/theme';
import { GlassButton } from './GlassButton';

/**
 * Back button and title over the page's light, for a route with `headerShown: false`: the system's
 * bar ends in a line there. Render it after the page's `LightScroll`.
 */
export function PageHeader({ title, children }: { title?: string; children?: ReactNode }) {
  const { ink } = useAppColors();
  const { top } = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.header, { top }]}>
      <GlassButton
        accessibilityLabel={t('back')}
        hitSlop={8}
        icon={I18nManager.isRTL ? 'chevron.right' : 'chevron.left'}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        testID="page-back"
      />
      <View pointerEvents="box-none" style={styles.middle}>
        {title ? (
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.3}
            numberOfLines={1}
            style={[styles.title, { color: ink }]}
          >
            {title}
          </Text>
        ) : (
          children
        )}
      </View>
      <View style={styles.end} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    position: 'absolute',
    start: 16,
    end: 16,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  middle: { flex: 1, alignItems: 'center' },
  end: { width: 44 },
  title: { fontSize: 17, fontWeight: '600' },
});

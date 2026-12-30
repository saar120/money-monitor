import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomFade } from '@/design/BottomFade';
import { LightScroll } from '@/design/LightScroll';
import { PageHeader } from '@/design/PageHeader';
import { PageLight, type PageLightProps } from '@/design/PageLight';
import { useAppColors } from '@/theme';

/** A pushed page without a native bar: light, scrolling content and the header over both. */
export function Page({
  title,
  header,
  light,
  testID,
  children,
}: {
  title?: string;
  /** Takes the title's place. */
  header?: ReactNode;
  light?: PageLightProps;
  testID?: string;
  children: ReactNode;
}) {
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.page, { backgroundColor: colors.canvas }]}>
      <PageLight {...light} />
      <LightScroll
        // Grows so that a connection state stays centred.
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 36 }}
        showsVerticalScrollIndicator={false}
        testID={testID}
      >
        {children}
      </LightScroll>
      <BottomFade />
      <PageHeader title={title}>{header}</PageHeader>
    </View>
  );
}

const styles = StyleSheet.create({ page: { flex: 1 } });

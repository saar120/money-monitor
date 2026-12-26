import { StyleSheet, View, type ScrollViewProps } from 'react-native';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSavedViewRoom } from '@/SavedViewStrip';
import { useAppColors } from '@/theme';

/** From the screen's top to the first line under a `PageHeader`, without the status bar. */
const HEADER_ROOM = 62;
/** Rows dissolve over this distance and are gone behind the title. */
const DISSOLVE = 30;

export function useHeaderRoom() {
  return useSafeAreaInsets().top + HEADER_ROOM + useSavedViewRoom();
}

/** The page's scroll view under a `PageHeader`: rows dissolve before they reach the title. */
export function LightScroll({ contentContainerStyle, ...props }: ScrollViewProps) {
  const { canvas } = useAppColors();
  const room = useHeaderRoom();
  const offset = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    offset.set(event.contentOffset.y);
  });
  // At the top the page's light shows all the way up.
  const shown = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, offset.get() / DISSOLVE)),
  }));
  return (
    <View style={styles.page}>
      <Animated.ScrollView
        {...props}
        contentContainerStyle={[{ paddingTop: room }, contentContainerStyle]}
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.fade,
          {
            height: room + 4,
            experimental_backgroundImage: `linear-gradient(to bottom, ${canvas} ${room + 4 - DISSOLVE}px, ${canvas}00)`,
          },
          shown,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  fade: { position: 'absolute', top: 0, start: 0, end: 0 },
});

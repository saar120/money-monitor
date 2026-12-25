import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppColors } from '@/theme';

/** The page dissolves over this distance, and is gone where the tab bar begins. */
const DISSOLVE = 36;

/**
 * Ends the page above the floating tab bar. The glass blurs whatever is behind it, so a row there
 * would show as a smear of its colour: from the top of the bar down there is only the page.
 */
export function BottomFade() {
  const { canvas } = useAppColors();
  // Within the tabs this includes the bar.
  const { bottom } = useSafeAreaInsets();
  return (
    <View
      pointerEvents="none"
      style={[
        styles.fade,
        {
          height: bottom + DISSOLVE,
          experimental_backgroundImage: `linear-gradient(to bottom, ${canvas}00, ${canvas} ${DISSOLVE}px)`,
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', start: 0, end: 0, bottom: 0 },
});

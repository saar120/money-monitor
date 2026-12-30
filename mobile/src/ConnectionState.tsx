import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QuietButton, StateBody } from './connect/StateBody';
import { StickerCluster } from './connect/StickerCluster';
import { useHeaderRoom } from './design/LightScroll';
import { PillButton } from './design/PillButton';
import { t } from './localization';
import { useMoneyData } from './MoneyData';
import { useFirstScreenReadyLayout } from './security/AuthGate';

export function ConnectionState({
  error: overrideError,
  onRetry,
}: { error?: string | null; onRetry?: () => void } = {}) {
  const { status, reload, availability, error: loadError } = useMoneyData();
  const error = overrideError ?? loadError;
  const loading = status === 'loading';
  const unpaired = status === 'unpaired';
  const saved = availability === 'saved-view' || availability === 'stale-saved-view';
  const { ref, padding, place } = useClearOfBars();
  const onFirstScreenLayout = useFirstScreenReadyLayout();

  // Wait for the local pairing / Saved View check before painting or releasing the launch cover.
  if (availability === 'booting') return null;

  return (
    <View
      ref={ref}
      onLayout={() => {
        place();
        onFirstScreenLayout();
      }}
      style={[styles.screen, padding]}
      testID="live-data-state"
    >
      <ScrollView
        alwaysBounceVertical={false}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="never"
      >
        <StateBody
          emblem={<StickerCluster breathing={loading} />}
          title={
            loading
              ? t('loadingFromYourMac')
              : unpaired
                ? t('connectYourMac')
                : saved
                  ? t('savedView')
                  : t('couldnTLoadYourFinances')
          }
          message={
            loading
              ? null
              : (error ??
                (unpaired
                  ? null
                  : saved
                    ? t('savedViewUnavailable')
                    : t('checkThatMoneyMonitorAndTailscaleAreRunningOnYourMac')))
          }
        >
          {!loading ? (
            <>
              {/* A failed load usually just needs a retry; re-pairing is the fallback. */}
              <PillButton
                label={unpaired ? t('scanCode') : t('tryAgain')}
                onPress={() =>
                  onRetry ? onRetry() : unpaired ? router.push('/scanner') : void reload()
                }
              />
              {!unpaired ? (
                <QuietButton label={t('pairAgain')} onPress={() => router.push('/scanner')} />
              ) : null}
              <QuietButton label={t('settings')} onPress={() => router.push('/settings')} />
            </>
          ) : null}
        </StateBody>
      </ScrollView>
    </View>
  );
}

/**
 * This fills whole pages and also the space under a page's header, so it measures where it is and
 * pads only for what the header or the tab bar would still cover.
 */
function useClearOfBars() {
  const ref = useRef<View>(null);
  const headerRoom = useHeaderRoom();
  const { bottom } = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [padding, setPadding] = useState({ paddingTop: 0, paddingBottom: 0 });
  const place = () =>
    ref.current?.measureInWindow((_x, y, _width, height) => {
      const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);
      setPadding({
        paddingTop: clamp(headerRoom - y, headerRoom),
        paddingBottom: clamp(bottom - (windowHeight - y - height), bottom),
      });
    });
  return { ref, padding, place };
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center' },
});

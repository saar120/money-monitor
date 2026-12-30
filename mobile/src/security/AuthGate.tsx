import { t } from '../localization';
import { Text } from '../LocalizedText';
import * as Device from 'expo-device';
import * as LocalAuthentication from 'expo-local-authentication';
import { SplashScreen, useIsFocused } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Image, Keyboard, Linking, StyleSheet, useColorScheme, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { ScaleButton } from '@/design/GlassButton';
import { PageLight } from '@/design/PageLight';
import { useAppColors } from '@/theme';
import {
  initialAuthGateState,
  nextLaunchCover,
  shouldReleasePrivacyCover,
  type AuthGateState,
  type LaunchCover,
} from './launch-cover';
import {
  attachPrivacyCoverGate,
  hasNativePrivacyCover,
  releasePrivacyCover,
} from './privacy-cover';

// Image assets have no module types here.
/* eslint-disable @typescript-eslint/no-require-imports */
const ICON = require('../../assets/icon.png') as number;
const DARK_ICON = require('../../assets/icon-dark.png') as number;
/* eslint-enable @typescript-eslint/no-require-imports */

// Process-level flag so language remounts know the native launch splash is already gone.
let nativeSplashVisible = true;
function hideNativeSplash() {
  if (!nativeSplashVisible) return;
  nativeSplashVisible = false;
  SplashScreen.hide();
}

const Unlocked = createContext(false);
export function useAppUnlocked() {
  return useContext(Unlocked);
}

const FirstScreenReady = createContext<() => void>(() => {});
export function useMarkFirstScreenReady() {
  return useContext(FirstScreenReady);
}

/** Returns an `onLayout` handler that releases the launch cover once this focused screen lays out. */
export function useFirstScreenReadyLayout() {
  const isFocused = useIsFocused();
  const markReady = useMarkFirstScreenReady();
  const laidOut = useRef(false);

  useEffect(() => {
    if (!isFocused || !laidOut.current) return;
    const frame = requestAnimationFrame(markReady);
    return () => cancelAnimationFrame(frame);
  }, [isFocused, markReady]);

  return useCallback(() => {
    laidOut.current = true;
    if (isFocused) markReady();
  }, [isFocused, markReady]);
}

export function AuthGate({
  children,
  previewLocked = false,
}: {
  children: ReactNode;
  previewLocked?: boolean;
}) {
  const colors = useAppColors();
  const scheme = useColorScheme();
  const [initialState] = useState<AuthGateState>(() =>
    initialAuthGateState({
      isDevice: Device.isDevice,
      previewLocked,
      inBackground: AppState.currentState === 'background',
    }),
  );
  const [state, setState] = useState<AuthGateState>(initialState);
  const [hasUnlocked, setHasUnlocked] = useState(initialState === 'unlocked');
  const [firstScreenReady, setFirstScreenReady] = useState(false);
  const [foregroundTick, setForegroundTick] = useState(0);
  const [cover, setCover] = useState<LaunchCover>(() =>
    nextLaunchCover({
      current: nativeSplashVisible ? 'splash' : 'none',
      state: initialState,
      firstScreenReady: false,
    }),
  );
  const [message, setMessage] = useState(t('financialInformationStaysHiddenUntilYouUnlock'));
  const inBackground = useRef(AppState.currentState === 'background');
  const needsAuthenticationAfterBackground = useRef(inBackground.current);
  const handledBackgroundGen = useRef(0);
  const handledReturnGen = useRef(0);
  const generation = useRef(0);
  const mounted = useRef(true);
  const activeAttempt = useRef<Promise<void> | null>(null);

  const effectiveCover = nextLaunchCover({ current: cover, state, firstScreenReady });
  const markFirstScreenReady = useCallback(() => setFirstScreenReady(true), []);

  useLayoutEffect(() => {
    if (effectiveCover !== cover) setCover(effectiveCover);
  }, [cover, effectiveCover]);

  useEffect(() => {
    if (effectiveCover !== 'splash') hideNativeSplash();
  }, [effectiveCover]);

  useEffect(() => {
    if (
      !shouldReleasePrivacyCover({
        effectiveCover,
        needsAuthenticationAfterBackground: needsAuthenticationAfterBackground.current,
      })
    )
      return;
    const frame = requestAnimationFrame(releasePrivacyCover);
    return () => cancelAnimationFrame(frame);
  }, [effectiveCover, foregroundTick]);

  const authenticate = useCallback((): Promise<void> => {
    if (previewLocked || !mounted.current) return Promise.resolve();
    if (activeAttempt.current) return activeAttempt.current;
    if (!Device.isDevice) {
      if (!inBackground.current) {
        setHasUnlocked(true);
        setState('unlocked');
      }
      return Promise.resolve();
    }
    const attempt = ++generation.current;
    const current = () =>
      mounted.current && generation.current === attempt && !inBackground.current;
    const promise = (async () => {
      try {
        const [hardware, enrolled] = await Promise.all([
          LocalAuthentication.hasHardwareAsync(),
          LocalAuthentication.isEnrolledAsync(),
        ]);
        if (!current()) return;
        if (!hardware || !enrolled) {
          setState('setup-required');
          setMessage(t('setUpFaceIDOrDeviceAuthenticationInIPhoneSettingsToUnlockMoneyMonitor'));
          return;
        }
        // Reveal the lock card behind the system prompt only once biometrics are actually requested.
        setState('authenticating');
        const result = await LocalAuthentication.authenticateAsync({
          promptMessage: t('unlockMoneyMonitor'),
          cancelLabel: t('keepLocked'),
          fallbackLabel: t('useDevicePasscode'),
          disableDeviceFallback: false,
        });
        if (!current()) return;
        if (result.success) {
          setHasUnlocked(true);
          setState('unlocked');
          setMessage(t('financialInformationStaysHiddenUntilYouUnlock'));
        } else {
          setState('locked');
          setMessage(t('moneyMonitorIsStillLockedTryAgainWhenYouAreReady'));
        }
      } catch {
        if (current()) {
          setState('locked');
          setMessage(t('moneyMonitorIsStillLockedTryAgainWhenYouAreReady'));
        }
      }
    })().finally(() => {
      if (activeAttempt.current === promise) activeAttempt.current = null;
    });
    activeAttempt.current = promise;
    return promise;
  }, [previewLocked]);

  useEffect(() => {
    mounted.current = true;
    if (initialState !== 'unlocked') void authenticate();

    const handleBackground = () => {
      inBackground.current = true;
      generation.current++;
      needsAuthenticationAfterBackground.current = true;
      setState('locked');
      // The keyboard has its own window above the lock and would type into the hidden screen.
      Keyboard.dismiss();
    };

    const handleForeground = () => {
      inBackground.current = false;
      if (!needsAuthenticationAfterBackground.current) return;
      needsAuthenticationAfterBackground.current = false;
      setForegroundTick((n) => n + 1);
      const pending = activeAttempt.current;
      if (pending)
        void pending.finally(() => {
          if (mounted.current && !inBackground.current) void authenticate();
        });
      else void authenticate();
    };

    // Prefer the native scene lifecycle events when PrivacyCover is linked so return-from-background
    // handoffs never race AppState and Control Center / Face ID inactivity never re-triggers auth.
    const detachPrivacyCover = attachPrivacyCoverGate({
      onDidEnterBackground: (bgGen) => {
        if (bgGen <= handledBackgroundGen.current) return;
        handledBackgroundGen.current = bgGen;
        handleBackground();
      },
      onReturnFromBackground: (bgGen) => {
        if (bgGen <= handledReturnGen.current) return;
        handledReturnGen.current = bgGen;
        if (bgGen > handledBackgroundGen.current) {
          handledBackgroundGen.current = bgGen;
          handleBackground();
        }
        handleForeground();
      },
    });

    const subscription = hasNativePrivacyCover()
      ? null
      : AppState.addEventListener('change', (nextState) => {
          if (nextState === 'background') handleBackground();
          if (nextState === 'active') handleForeground();
        });

    return () => {
      mounted.current = false;
      generation.current++;
      detachPrivacyCover();
      subscription?.remove();
    };
  }, [authenticate, initialState]);

  const locked = state !== 'unlocked';
  const interactive = effectiveCover === 'none' && !locked;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {hasUnlocked ? (
        <View
          accessibilityElementsHidden={!interactive}
          importantForAccessibility={interactive ? 'auto' : 'no-hide-descendants'}
          pointerEvents={interactive ? 'auto' : 'none'}
          style={[styles.content, locked && styles.hiddenContent]}
        >
          <FirstScreenReady.Provider value={markFirstScreenReady}>
            <Unlocked.Provider value={!locked}>{children}</Unlocked.Provider>
          </FirstScreenReady.Provider>
        </View>
      ) : null}
      {/* Sheets and modals are presented above this React tree, so the lock is too. */}
      {effectiveCover === 'lock' ? (
        <FullWindowOverlay>
          <View style={[styles.screen, { backgroundColor: colors.canvas }]} testID="auth-gate">
            <PageLight first={colors.muted} />
            <View
              accessibilityElementsHidden
              style={[styles.appMark, { backgroundColor: colors.raised }]}
            >
              <Image source={scheme === 'dark' ? DARK_ICON : ICON} style={styles.appIcon} />
            </View>
            <Text
              accessibilityLabel={t('moneyMonitorIsLocked')}
              style={[styles.title, { color: colors.ink }]}
            >
              {t('appName')}
            </Text>
            {/* The message speaks up only when there is something to do about it. */}
            {state === 'setup-required' ||
            message === t('moneyMonitorIsStillLockedTryAgainWhenYouAreReady') ? (
              <Text style={[styles.message, { color: colors.muted }]}>{message}</Text>
            ) : null}
            {state === 'locked' && !previewLocked ? (
              <ScaleButton
                accessibilityLabel={t('unlockMoneyMonitor')}
                onPress={() => void authenticate()}
                style={[styles.unlockButton, { backgroundColor: colors.ink }]}
              >
                <SymbolView name="faceid" size={21} tintColor={colors.canvas} />
                <Text style={[styles.unlockLabel, { color: colors.canvas }]}>{t('unlock')}</Text>
              </ScaleButton>
            ) : null}
            {state === 'setup-required' ? (
              <ScaleButton
                accessibilityLabel={t('openIPhoneSettings')}
                onPress={() => void Linking.openSettings()}
                style={[styles.unlockButton, { backgroundColor: colors.ink }]}
              >
                <SymbolView name="gearshape.fill" size={19} tintColor={colors.canvas} />
                <Text style={[styles.unlockLabel, { color: colors.canvas }]}>
                  {t('openSettings')}
                </Text>
              </ScaleButton>
            ) : null}
          </View>
        </FullWindowOverlay>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
  hiddenContent: { opacity: 0 },
  screen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  appMark: {
    padding: 3,
    borderRadius: 32,
    borderCurve: 'continuous',
    marginBottom: 24,
    transform: [{ rotate: '-4deg' }],
    shadowColor: '#0e0f12',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 9,
  },
  appIcon: { width: 84, height: 84, borderRadius: 29, borderCurve: 'continuous' },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  message: { marginTop: 12, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  unlockButton: {
    minWidth: 200,
    minHeight: 56,
    marginTop: 30,
    borderRadius: 28,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  unlockLabel: { fontSize: 18, fontWeight: '600' },
});

import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmblemSticker } from '@/connect/EmblemSticker';
import { QuietButton, StateBody } from '@/connect/StateBody';
import { StickerCluster } from '@/connect/StickerCluster';
import { GlassButton } from '@/design/GlassButton';
import { PillButton } from '@/design/PillButton';
import { useAppUnlocked } from '@/security/AuthGate';
import { useMoneyData } from '@/MoneyData';
import { completePairing, type PairingProgress } from '@/mobile-api';
import { checkMobileHealth, type MobileHealthResult } from '@/pairing/check-mobile-health';
import { parsePairingQr, type PairingQrPayload } from '@/pairing/parse-pairing-qr';
import {
  storePairingCredential,
  type PairingCredential,
} from '@/security/pairing-credential-store';
import { useAppColors } from '@/theme';

type ScanState =
  | { kind: 'scanning' }
  | { kind: 'working'; pairing: PairingQrPayload; progress: 'checking' | PairingProgress }
  | {
      kind: 'result';
      pairing?: PairingQrPayload;
      health?: MobileHealthResult;
      connected?: boolean;
      error?: string;
    };

export default function ScannerScreen() {
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const unlocked = useAppUnlocked();
  const [permission, requestPermission] = useCameraPermissions();
  const [state, setState] = useState<ScanState>({ kind: 'scanning' });
  const pairingController = useRef<AbortController | null>(null);
  const { reload } = useMoneyData();
  const generation = useRef(0);
  const issued = useRef<{
    pairing: PairingQrPayload;
    credential: PairingCredential;
    health: MobileHealthResult;
  } | null>(null);

  useEffect(
    () => () => {
      generation.current++;
      pairingController.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (state.kind !== 'result') return;
    const message = state.connected ? t('connectedToMac') : t('couldNotConnectToMac');
    AccessibilityInfo.announceForAccessibility(message);
  }, [state]);

  async function onScanned(result: BarcodeScanningResult) {
    if (!unlocked || AppState.currentState !== 'active') return;
    if (state.kind !== 'scanning' || pairingController.current) return;
    const controller = new AbortController();
    pairingController.current = controller;
    const attempt = ++generation.current;
    const current = () => attempt === generation.current && !controller.signal.aborted;
    try {
      const pairing = parsePairingQr(result.data);
      setState({ kind: 'working', pairing, progress: 'checking' });
      const health = await checkMobileHealth(pairing, 8000, controller.signal);
      if (!current()) return;
      if (!health.reachable) {
        setState({ kind: 'result', pairing, health });
        return;
      }
      const credential = await completePairing(
        pairing,
        Device.deviceName ?? Device.modelName ?? 'iPhone',
        (progress) => {
          if (current()) setState({ kind: 'working', pairing, progress });
        },
        controller.signal,
      );
      if (!current()) return;
      issued.current = { pairing, credential, health };
      await storePairingCredential(credential, controller.signal);
      if (!current()) return;
      issued.current = null;
      await reload();
      if (current()) setState({ kind: 'result', pairing, health, connected: true });
    } catch (error) {
      if (current())
        setState({
          kind: 'result',
          error: error instanceof Error ? error.message : t('theQRCodeCouldNotBeRead'),
        });
    } finally {
      if (pairingController.current === controller) pairingController.current = null;
    }
  }
  async function retry() {
    const pending = issued.current;
    if (!pending) {
      setState({ kind: 'scanning' });
      return;
    }
    if (Date.parse(pending.pairing.expiresAt) <= Date.now()) {
      issued.current = null;
      setState({ kind: 'scanning' });
      return;
    }
    const controller = new AbortController();
    pairingController.current = controller;
    const attempt = ++generation.current;
    setState({ kind: 'working', pairing: pending.pairing, progress: 'exchanging' });
    try {
      await storePairingCredential(pending.credential, controller.signal);
      if (controller.signal.aborted || attempt !== generation.current) return;
      issued.current = null;
      await reload();
      if (!controller.signal.aborted && attempt === generation.current)
        setState({
          kind: 'result',
          pairing: pending.pairing,
          health: pending.health,
          connected: true,
        });
    } catch (error) {
      if (!controller.signal.aborted && attempt === generation.current)
        setState({
          kind: 'result',
          error: error instanceof Error ? error.message : t('couldNotConnectToMac'),
        });
    } finally {
      if (pairingController.current === controller) pairingController.current = null;
    }
  }
  function close() {
    generation.current++;
    pairingController.current?.abort();
    router.back();
  }

  if (!permission) {
    return (
      <View style={[styles.page, { backgroundColor: colors.canvas }]}>
        <ActivityIndicator color={colors.ink} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.page, { backgroundColor: colors.canvas }]} testID="qr-permission">
        <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.centred}>
          <StateBody
            emblem={<StickerCluster />}
            title={t('scanTheCodeOnYourMac')}
            message={
              permission.canAskAgain
                ? t('cameraAccessIsUsedOnlyToReadAMoneyMonitorPairingQRNoImageIsSaved')
                : t('cameraAccessIsOffEnableItInSettingsToScanThePairingCode')
            }
          >
            <PillButton
              label={permission.canAskAgain ? t('allowCamera') : t('openSettings')}
              onPress={() =>
                void (permission.canAskAgain ? requestPermission() : Linking.openSettings())
              }
            />
            <QuietButton label={t('cancel')} onPress={close} />
          </StateBody>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.scanner} testID="qr-scanner">
      {unlocked && state.kind === 'scanning' && (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={onScanned}
        />
      )}
      {state.kind === 'scanning' ? (
        <View style={styles.targetArea}>
          <View style={styles.target} />
          <Text style={styles.scanInstruction}>{t('holdThePairingCodeInsideTheFrame')}</Text>
        </View>
      ) : (
        <ScanResult
          state={state}
          onAgain={() => void retry()}
          onDone={() => router.replace('/(tabs)/home')}
        />
      )}
      <View style={[styles.close, { top: insets.top + 8 }]}>
        <GlassButton
          accessibilityLabel={t('closeScanner')}
          hitSlop={8}
          icon="xmark"
          onPress={close}
        />
      </View>
    </View>
  );
}

const STEPS = ['checking', 'requesting', 'awaiting-approval', 'exchanging'] as const;

function ScanResult({
  state,
  onAgain,
  onDone,
}: {
  state: Exclude<ScanState, { kind: 'scanning' }>;
  onAgain: () => void;
  onDone: () => void;
}) {
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const working = state.kind === 'working';
  const connected = state.kind === 'result' && state.connected === true;
  const progress = state.kind === 'working' ? state.progress : null;
  const title =
    progress === 'checking'
      ? t('checkingYourMac')
      : progress === 'requesting'
        ? t('requestingAccess')
        : progress === 'awaiting-approval'
          ? t('approveOnYourMac')
          : progress === 'exchanging'
            ? t('finishingPairing')
            : connected
              ? t('connected')
              : t('couldNotConnect');
  const message =
    state.kind === 'result' && state.error
      ? state.error
      : state.kind === 'result' && state.health && !state.health.reachable
        ? state.health.message
        : null;
  const step = progress ? STEPS.indexOf(progress) : -1;

  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.result,
        {
          backgroundColor: colors.canvas,
          paddingTop: insets.top + 60,
          paddingBottom: Math.max(insets.bottom, 18),
        },
      ]}
      testID={connected ? 'connectivity-reachable' : 'connectivity-result'}
    >
      <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.centred}>
        <StateBody
          emblem={
            working ? (
              <StickerCluster breathing />
            ) : connected ? (
              <EmblemSticker symbol="checkmark" tint={colors.positive} success />
            ) : (
              <EmblemSticker symbol="exclamationmark" tint={colors.warning} />
            )
          }
          title={title}
          message={message}
        >
          {working ? (
            <View accessibilityElementsHidden style={styles.steps}>
              {STEPS.map((name, index) => (
                <View
                  key={name}
                  style={[
                    styles.step,
                    { backgroundColor: index <= step ? colors.ink : colors.fill },
                  ]}
                />
              ))}
            </View>
          ) : (
            <PillButton
              label={connected ? t('viewHome') : t('scanAnotherCode')}
              onPress={connected ? onDone : onAgain}
            />
          )}
          {!connected && state.pairing ? (
            <Text numberOfLines={2} style={[styles.serverAddress, { color: colors.faint }]}>
              {state.pairing.baseURL}
            </Text>
          ) : null}
        </StateBody>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'center' },
  centred: { flexGrow: 1, justifyContent: 'center' },
  scanner: { flex: 1, backgroundColor: '#000000' },
  close: { position: 'absolute', start: 16 },
  targetArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  target: {
    width: 260,
    height: 260,
    borderRadius: 40,
    borderCurve: 'continuous',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    // The spread dims everything around the frame and follows its corners.
    boxShadow: '0 0 0 2000px rgba(0, 0, 0, 0.55)',
  },
  scanInstruction: {
    color: '#FFFFFF',
    marginTop: 28,
    paddingHorizontal: 32,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '600',
    textAlign: 'center',
  },
  result: { position: 'absolute', top: 0, start: 0, end: 0, bottom: 0 },
  steps: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  step: { width: 44, height: 5, borderRadius: 3 },
  serverAddress: { marginTop: 12, fontSize: 13, lineHeight: 18, textAlign: 'center' },
});

import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  deletePairingCredential,
  readPairingCredential,
  storePairingCredential,
} from '@/security/pairing-credential-store';
import { PillButton } from '@/design/PillButton';
import { Page } from '@/settings/Page';
import { useAppColors } from '@/theme';

const dummyCredential = {
  serverId: '11111111-1111-4111-8111-111111111111',
  baseURL: 'https://money-monitor.example.ts.net/money-monitor',
  token: 'D'.repeat(43),
};

export default function FoundationScreen() {
  const colors = useAppColors();
  const [status, setStatus] = useState(t('readyNoCredentialOperationHasRun'));

  async function perform(operation: 'store' | 'read' | 'delete') {
    try {
      if (operation === 'store') {
        await storePairingCredential(dummyCredential);
        setStatus(t('dummyPairingCredentialStoredInTheIOSKeychain'));
      } else if (operation === 'read') {
        const credential = await readPairingCredential();
        setStatus(
          credential
            ? t('readCredentialFor', { id: credential.serverId.slice(0, 8) })
            : t('noPairingCredentialIsStored'),
        );
      } else {
        await deletePairingCredential();
        setStatus(t('pairingCredentialDeleted'));
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : t('theCredentialOperationFailed'));
    }
  }

  return (
    <Page title={t('foundationChecks')}>
      <View style={styles.content}>
        <Text style={[styles.title, { color: colors.ink }]}>{t('secureCredentialStorage')}</Text>
        <Text style={[styles.explanation, { color: colors.muted }]}>
          {t(
            'thisExercisesTheExactStoreReadAndDeleteOperationsReservedForAFuturePairingCredential',
          )}
        </Text>
        <Text style={[styles.status, { color: colors.ink }]} testID="secure-store-status">
          {status}
        </Text>
        <View style={styles.buttons}>
          <PillButton label={t('storeDummyCredential')} onPress={() => void perform('store')} />
          <PillButton
            label={t('readCredential')}
            onPress={() => void perform('read')}
            tint={colors.ink}
          />
          <PillButton
            label={t('deleteCredential')}
            onPress={() => void perform('delete')}
            tint={colors.critical}
          />
        </View>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  explanation: { marginTop: 8, fontSize: 15, lineHeight: 21 },
  status: { minHeight: 74, paddingVertical: 22, fontSize: 15, lineHeight: 21 },
  buttons: { gap: 10 },
});

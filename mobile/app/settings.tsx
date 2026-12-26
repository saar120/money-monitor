import Constants from 'expo-constants';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Group, GroupRow } from '@/design/Group';
import { t } from '@/localization';
import { useMoneyData } from '@/MoneyData';
import { LanguageGroup } from '@/settings/LanguageGroup';
import { Page } from '@/settings/Page';

export default function SettingsScreen() {
  const { availability } = useMoneyData();
  const connection =
    availability === 'live' || availability === 'refreshing-live' || availability === 'fixture'
      ? t('connected')
      : availability === 'saved-view' || availability === 'stale-saved-view'
        ? t('savedView')
        : t('notConnected');
  const version = Constants.expoConfig?.version;

  return (
    <Page title={t('settings')}>
      <View style={styles.content}>
        <LanguageGroup />
        <View style={styles.section}>
          <Group>
            <GroupRow label={t('yourMac')} value={connection} />
            <GroupRow
              label={availability === 'unpaired' ? t('scanPairingCode') : t('pairAgain')}
              onPress={() => router.push('/scanner')}
            />
          </Group>
        </View>
        {version ? (
          <Group>
            <GroupRow label={t('version')} value={version} />
          </Group>
        ) : null}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12 },
  section: { marginTop: 12 },
});

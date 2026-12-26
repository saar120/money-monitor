import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import { ConnectionState } from '@/ConnectionState';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useMoneyData } from '@/MoneyData';
import { Page } from '@/settings/Page';
import { useAppColors } from '@/theme';

export default function AccountsAttentionScreen() {
  const colors = useAppColors();
  const { home, status } = useMoneyData();
  if (status !== 'ready' || !home)
    return (
      <Page title={t('accounts')}>
        <ConnectionState />
      </Page>
    );

  const accounts = home.freshness.filter((account) => account.state === 'stale');

  return (
    <Page testID="account-attention-screen" title={t('accounts')}>
      <View style={styles.list}>
        {accounts.map((account) => (
          <View key={account.account} style={styles.row}>
            <View style={[styles.icon, { backgroundColor: colors.fill }]}>
              <SymbolView name="building.columns.fill" size={19} tintColor={colors.ink} />
            </View>
            <View style={styles.copy}>
              <Text style={[styles.account, { color: colors.ink }]}>{account.account}</Text>
              <Text style={[styles.detail, { color: colors.warning }]}>{account.detail}</Text>
            </View>
          </View>
        ))}
        {accounts.length ? (
          <Text style={[styles.foot, { color: colors.faint }]}>{t('fixTheseOnYourMac')}</Text>
        ) : null}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20, paddingTop: 12 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, minWidth: 0, paddingVertical: 8 },
  account: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  detail: { marginTop: 2, fontSize: 14, lineHeight: 19 },
  foot: { marginTop: 24, fontSize: 14, lineHeight: 19, textAlign: 'center' },
});

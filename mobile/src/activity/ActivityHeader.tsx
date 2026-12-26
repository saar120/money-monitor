import { useMemo, useState, useEffect, type RefObject } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { router } from 'expo-router';
import { Text } from '@/LocalizedText';
import { t, useLanguage } from '@/localization';
import { useAppColors } from '@/theme';
import { GlassButton, ScaleButton } from '@/design/GlassButton';
import { Mark } from '@/design/Mark';
import { PageLight } from '@/design/PageLight';
import { useCategoryColor } from './category-colors';
import type { Selection } from './useSelection';
import type { ActivityCriteria } from '@/MoneyData';
import type { Transaction } from '@/fixtures.ts';
import type { activeFilters } from '@/activity-filters.ts';

type Props = {
  selection: Selection;
  monthly: boolean;
  canMutate: boolean;
  query: string;
  setQuery: (v: string) => void;
  criteria: ActivityCriteria;
  setCriteria: (v: ActivityCriteria) => void;
  transactions: Transaction[];
  currentDate: string;
  filters: ReturnType<typeof activeFilters>;
  isUnfiltered: boolean;
  searchBar: RefObject<TextInput | null>;
  top: number;
  reviewCount: number;
  hasMore: boolean;
  error: boolean;
  refreshing: boolean;
  onFilters: () => void;
};
export function ActivityHeader({
  selection,
  monthly,
  canMutate,
  query,
  setQuery,
  criteria,
  setCriteria,
  transactions,
  currentDate,
  filters,
  isUnfiltered,
  searchBar,
  top,
  reviewCount,
  hasMore,
  error,
  refreshing,
  onFilters,
}: Props) {
  const c = useAppColors();
  const color = useCategoryColor();
  const { language } = useLanguage();
  const [dismissed, dismiss] = useState(false);
  useEffect(() => {
    if (!error || refreshing) dismiss(false);
  }, [error, refreshing]);
  const { selecting, allVisibleSelected, bulkBusy, bulkMessage } = selection;
  const [first, second] = useMemo(() => {
    const sums = new Map<string, number>();
    for (const row of transactions)
      sums.set(row.category, (sums.get(row.category) ?? 0) + Math.max(0, -row.amount));
    return [...sums.keys()].sort((a, b) => sums.get(b)! - sums.get(a)!);
  }, [transactions]);
  // The light dissolves with the header: the first day heading is opaque and would cut it off.
  const [lightHeight, setLightHeight] = useState(top + 200);
  const count = filters.length;
  const all = allVisibleSelected ? t('deselectAll') : t('selectAll');
  const controls = selecting ? (
    <>
      {!!transactions.length && (
        <GlassButton
          accessibilityLabel={all}
          disabled={!!bulkBusy}
          onPress={selection.toggleSelectAll}
          testID="activity-select-all"
        >
          {all}
        </GlassButton>
      )}
      <GlassButton
        accessibilityLabel={t('done')}
        disabled={!!bulkBusy}
        onPress={selection.exitSelection}
        testID="activity-toggle-select"
      >
        {t('done')}
      </GlassButton>
    </>
  ) : (
    <>
      {canMutate && !!transactions.length && (
        <GlassButton
          accessibilityLabel={t('select')}
          disabled={!!bulkBusy}
          icon="checkmark.circle"
          testID="activity-toggle-select"
          onPress={() => selection.start()}
        />
      )}
      <View>
        <GlassButton
          accessibilityLabel={count ? t('filtersCount', { count }) : t('filters')}
          icon="line.3.horizontal.decrease"
          onPress={onFilters}
          testID="activity-open-filters"
        />
        {!!count && (
          <View pointerEvents="none" style={[styles.badge, { backgroundColor: c.ink }]}>
            <Text style={{ color: c.onInk, fontSize: 11, fontWeight: '700' }}>{count}</Text>
          </View>
        )}
      </View>
    </>
  );
  const shortcuts: { key: string; label: string; apply: ActivityCriteria }[] = [
    {
      key: 'month',
      label: t('thisMonth2'),
      apply: {
        startDate: currentDate.slice(0, 8) + '01',
        endDate: currentDate,
      },
    },
    { key: 'pending', label: t('pending'), apply: { status: 'pending' } },
    { key: 'debit', label: t('expenses'), apply: { direction: 'debit' } },
    { key: 'credit', label: t('credits'), apply: { direction: 'credit' } },
  ];
  const clearAll = () => {
    setQuery('');
    setCriteria({ inclusion: 'all' });
  };
  return (
    <View
      style={styles.header}
      onLayout={(event) => setLightHeight(top + event.nativeEvent.layout.height)}
    >
      {!monthly && first && (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', start: 0, end: 0, top: -top, height: lightHeight }}
        >
          <PageLight first={color(first)} second={color(second ?? first)} height={lightHeight} />
          <View
            style={[
              styles.dissolve,
              {
                experimental_backgroundImage: `linear-gradient(to bottom, ${c.canvas}00, ${c.canvas})`,
              },
            ]}
          />
        </View>
      )}
      {!monthly && (
        <View style={styles.line}>
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.4}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.title, { color: c.ink }]}
          >
            {t('activity')}
          </Text>
          {controls}
        </View>
      )}
      <View style={styles.line}>
        <View style={[styles.search, { backgroundColor: c.fill }]}>
          <SymbolView name="magnifyingglass" size={17} tintColor={c.muted} />
          <TextInput
            ref={searchBar}
            accessibilityLabel={t('merchantCategoryOrAccount')}
            clearButtonMode="while-editing"
            onChangeText={setQuery}
            placeholder={t('merchantCategoryOrAccount')}
            placeholderTextColor={c.muted}
            returnKeyType="search"
            style={[
              styles.searchInput,
              {
                color: c.ink,
                textAlign: language === 'he' ? 'right' : 'left',
                writingDirection: language === 'he' ? 'rtl' : 'ltr',
              },
            ]}
            value={query}
          />
        </View>
        {monthly && controls}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.chips}
      >
        {!monthly && reviewCount > 0 && (
          <ScaleButton
            accessibilityRole="button"
            accessibilityLabel={t('reviewCount', { count: reviewCount })}
            accessibilityHint={t('opensTheReviewQueue')}
            onPress={() => router.push('/review')}
            testID="activity-start-review"
            style={[styles.chip, { backgroundColor: c.fill }]}
          >
            {transactions
              .filter((row) => row.needsReview)
              .slice(0, 2)
              .map((row, i) => (
                <Mark
                  key={row.id}
                  name={row.merchant}
                  category={row.category}
                  categoryColor={color(row.category)}
                  size={22}
                  style={{
                    marginStart: i ? -14 : 0,
                    transform: [{ rotate: i ? '8deg' : '-8deg' }],
                  }}
                />
              ))}
            <Text maxFontSizeMultiplier={1.4} style={[styles.label, { color: c.ink }]}>
              {t('reviewCount', { count: reviewCount })}
            </Text>
          </ScaleButton>
        )}
        {(count ? filters : shortcuts).map((item) => {
          const active = 'clear' in item;
          return (
            <ScaleButton
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={
                active ? t('removeActivityFilter', { filter: item.label }) : item.label
              }
              testID={`activity-${active ? 'remove' : 'quick'}-${item.key}`}
              onPress={() => setCriteria({ ...criteria, ...(active ? item.clear : item.apply) })}
              style={[styles.chip, { backgroundColor: active ? c.ink : c.fill }]}
            >
              <Text
                maxFontSizeMultiplier={1.4}
                style={[styles.label, { color: active ? c.canvas : c.ink }]}
              >
                {item.label}
              </Text>
              {active && <SymbolView name="xmark" size={11} tintColor={c.canvas} />}
            </ScaleButton>
          );
        })}
        {!isUnfiltered && (
          <ScaleButton
            accessibilityRole="button"
            testID="activity-clear-all"
            style={styles.chip}
            onPress={clearAll}
          >
            <Text maxFontSizeMultiplier={1.4} style={[styles.label, { color: c.muted }]}>
              {t('clearActivity')}
            </Text>
          </ScaleButton>
        )}
      </ScrollView>
      {error && !dismissed && (
        <Message failure text={t('couldnTRefreshPullToRetry')} close={() => dismiss(true)} />
      )}
      {bulkMessage && (
        <Message
          failure={bulkMessage.kind === 'error'}
          text={bulkMessage.text}
          close={() => selection.setBulkMessage(null)}
          testID="activity-bulk-message"
        />
      )}
      {!isUnfiltered && (
        <Text style={{ paddingHorizontal: 20, fontSize: 15, color: c.muted }}>
          {t('transactionCount', { count: transactions.length })}
          {hasMore ? '+' : ''}
        </Text>
      )}
    </View>
  );
}
function Message({
  failure,
  text,
  close,
  testID,
}: {
  failure: boolean;
  text: string;
  close: () => void;
  testID?: string;
}) {
  const c = useAppColors();
  const color = failure ? c.warning : c.ink;
  return (
    <ScaleButton
      accessibilityRole="button"
      accessibilityLabel={text}
      onPress={close}
      testID={testID}
      style={[styles.line, styles.chip, { backgroundColor: c.fill, paddingVertical: 8 }]}
    >
      <SymbolView
        name={failure ? 'exclamationmark.circle' : 'checkmark.circle'}
        size={16}
        tintColor={color}
      />
      <Text style={{ flex: 1, color, fontSize: 15 }}>{text}</Text>
      <SymbolView name="xmark" size={12} tintColor={color} />
    </ScaleButton>
  );
}
const styles = StyleSheet.create({
  header: { paddingTop: 8, gap: 12 },
  dissolve: { position: 'absolute', start: 0, end: 0, bottom: 0, height: 130 },
  line: { marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: -1 },
  badge: {
    position: 'absolute',
    top: -2,
    end: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, minWidth: 0, height: 44, fontSize: 17 },
  chips: { paddingHorizontal: 20, gap: 8 },
  chip: {
    minHeight: 36,
    borderRadius: 18,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  label: { fontSize: 15, fontWeight: '600' },
});

import Animated, {
  LinearTransition,
  useReducedMotion,
  useSharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomFade } from '@/design/BottomFade';
import { ActivityEmpty } from './ActivityEmpty';
import { ActivityHeader } from './ActivityHeader';
import { SelectionBar } from './SelectionBar';
import { TransactionRow, type OpenRow } from './TransactionRow';
import { useSelection } from './useSelection';
import { groupTransactions } from './group-transactions.ts';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { router } from 'expo-router';

import { useEffect, useMemo, useRef, useState } from 'react';

import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  TextInput,
  View,
  type ViewProps,
} from 'react-native';
import { activeFilters } from '@/activity-filters.ts';
import { ConnectionState } from '@/ConnectionState';
import { ActivityFiltersSheet } from '@/ActivityFiltersSheet';
import { CategoryPickerSheet } from '@/CategoryPickerSheet';
import { useActivityTransactions, useMoneyData, type ActivityCriteria } from '@/MoneyData';
import { formatMoney } from '@/money';
import type { Transaction } from '@/fixtures';
import { useAppColors } from '@/theme';
import { useFirstScreenReadyLayout } from '@/security/AuthGate';

type Section = ReturnType<typeof groupTransactions>[number];
const AnimatedList = Animated.createAnimatedComponent(SectionList<Transaction, Section>);
export function ActivityList({ initial }: { initial?: ActivityCriteria }) {
  const colors = useAppColors();
  const onFirstScreenLayout = useFirstScreenReadyLayout();

  const [query, setQuery] = useState('');
  const [criteria, setCriteria] = useState<ActivityCriteria>(initial ?? { inclusion: 'all' });
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [reviewOptions, setReviewOptions] = useState<{
    categories: string[];
    owners: string[];
  }>({
    categories: [],
    owners: [],
  });
  const [refreshing, setRefreshing] = useState(false);
  const searchBar = useRef<TextInput>(null);
  const money = useMoneyData();
  const result = useActivityTransactions(query, 'all', criteria, true);
  const transactions = result.transactions;

  const selection = useSelection(transactions, query, criteria);
  const { selecting, picker, setPicker } = selection;
  const open = useRef<OpenRow | null>(null);
  function close() {
    open.current?.close();
    open.current = null;
  }
  const { top, bottom } = useSafeAreaInsets();
  const [barHeight, setBarHeight] = useState(132);
  const covered = useSharedValue(false);
  const scroll = useAnimatedScrollHandler((event) => {
    covered.value = event.contentOffset.y > 4;
  });
  const strip = useAnimatedStyle(() => ({
    opacity: withTiming(covered.value ? 1 : 0, { duration: 160 }),
  }));
  useEffect(close, [selecting, query, criteria, money.canMutate]);
  const filters = activeFilters(criteria);
  const advancedFilters = filters.length;
  const isUnfiltered = !query.trim() && advancedFilters === 0;
  const currentDate = money.home?.currentDate ?? new Date().toISOString().slice(0, 10);
  const categories = useMemo(
    () =>
      [...new Set([...reviewOptions.categories, ...transactions.map((item) => item.category)])]
        .filter((item) => item !== 'Uncategorized')
        .sort(),
    [reviewOptions.categories, transactions],
  );
  const filterCategories = useMemo(() => ['Uncategorized', ...categories], [categories]);
  const accounts = useMemo(
    () =>
      [...(money.home?.accounts ?? [])].sort((left, right) =>
        left.label.localeCompare(right.label),
      ),
    [money.home?.accounts],
  );
  const owners = useMemo(
    () => [...new Set([...reviewOptions.owners, ...transactions.map((item) => item.owner)])].sort(),
    [reviewOptions.owners, transactions],
  );

  useEffect(() => {
    void money
      .loadReviewOptions()
      .then(setReviewOptions)
      .catch(() => undefined);
  }, [money.loadReviewOptions]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await money.reload();
    } finally {
      setRefreshing(false);
    }
  };

  const sections = useMemo(
    () => groupTransactions(transactions, currentDate),
    [currentDate, transactions],
  );

  if (money.status !== 'ready' || !money.home) return <ConnectionState />;

  return (
    <View onLayout={onFirstScreenLayout} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <AnimatedList
        CellRendererComponent={ActivityCell}
        contentContainerStyle={{ paddingBottom: bottom + 36 + (selecting ? barHeight : 0) }}
        contentInsetAdjustmentBehavior={initial ? 'automatic' : 'never'}
        contentInset={initial ? undefined : { top }}
        contentOffset={initial ? undefined : { x: 0, y: -top }}
        scrollIndicatorInsets={initial ? undefined : { top }}
        onScroll={initial ? undefined : scroll}
        onScrollBeginDrag={close}
        stickySectionHeadersEnabled
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        sections={sections}
        keyExtractor={(item) => item.id}
        onEndReached={() => {
          if (!result.error) result.loadMore();
        }}
        onEndReachedThreshold={0.35}
        testID={refreshing ? 'activity-screen-refreshing' : 'activity-screen'}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.ink}
          />
        }
        ListHeaderComponent={
          <ActivityHeader
            {...{
              selection,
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
            }}
            monthly={!!initial}
            canMutate={money.canMutate}
            reviewCount={money.home.reviewCount}
            hasMore={result.hasMore}
            error={!!money.error}
            refreshing={refreshing}
            onFilters={() => {
              close();
              searchBar.current?.blur();
              setFiltersVisible(true);
            }}
          />
        }
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { backgroundColor: colors.canvas }]}>
            <Text
              maxFontSizeMultiplier={1.5}
              numberOfLines={1}
              style={[styles.sectionTitle, { color: colors.ink }]}
            >
              {section.title}
            </Text>
            {section.total === null ? null : (
              <Text
                maxFontSizeMultiplier={1.3}
                numberOfLines={1}
                testID={`section-total-${section.id}`}
                style={[styles.sectionTotal, { color: colors.muted }]}
              >
                {formatMoney(section.total.value, section.total.currencyCode, true)}
              </Text>
            )}
            <View
              pointerEvents="none"
              style={[
                styles.fade,
                {
                  experimental_backgroundImage: `linear-gradient(to bottom, ${colors.canvas}, ${colors.canvas}00)`,
                },
              ]}
            />
          </View>
        )}
        renderItem={({ item }) => (
          <TransactionRow
            transaction={item}
            open={open}
            selection={selection}
            canMutate={money.canMutate}
            blur={() => searchBar.current?.blur()}
            onDetails={() => router.push(`/transaction/${item.id}`)}
          />
        )}
        ListEmptyComponent={<ActivityEmpty result={result} isUnfiltered={isUnfiltered} />}
        ListFooterComponent={
          result.loadingMore ? (
            <ActivityIndicator color={colors.ink} style={styles.loadingMore} />
          ) : result.error && transactions.length && result.hasMore ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => result.loadMore()}
              style={({ pressed }) => [styles.retryMore, { opacity: pressed ? 0.62 : 1 }]}
            >
              <Text style={[styles.retryMoreText, { color: colors.ink }]}>
                {t('tryLoadingMore')}
              </Text>
            </Pressable>
          ) : null
        }
      />

      <BottomFade />
      {!initial && (
        <Animated.View
          pointerEvents="none"
          style={[styles.strip, { height: top, backgroundColor: colors.canvas }, strip]}
        />
      )}
      {selecting && <SelectionBar selection={selection} bottom={bottom} onHeight={setBarHeight} />}
      <ActivityFiltersSheet
        accounts={accounts}
        categories={filterCategories}
        currentDate={currentDate}
        onApply={(value) => {
          setCriteria(value);
          setFiltersVisible(false);
        }}
        onClose={() => setFiltersVisible(false)}
        owners={owners}
        value={criteria}
        visible={filtersVisible}
      />
      <CategoryPickerSheet
        categories={categories}
        onClose={() => setPicker(null)}
        onSelect={(category) => void selection.applyCategory(category)}
        selected={picker?.kind === 'row' ? picker.transaction.category : ''}
        title={t('changeCategory')}
        visible={!!picker}
      />
    </View>
  );
}

function ActivityCell({ children, ...props }: ViewProps) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      {...props}
      collapsable={false}
      layout={reduced ? undefined : LinearTransition.duration(180)}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  strip: { position: 'absolute', start: 0, end: 0, top: 0 },
  fade: { position: 'absolute', start: 0, end: 0, bottom: -12, height: 12 },
  sectionHeader: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sectionTitle: { flex: 1, fontSize: 20, lineHeight: 25, fontWeight: '700' },
  sectionTotal: { flexShrink: 1, fontSize: 15, fontVariant: ['tabular-nums'] },
  loadingMore: { paddingVertical: 24 },
  retryMore: { minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  retryMoreText: { fontSize: 14, fontWeight: '600' },
});

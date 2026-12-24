import Animated, { LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { DirectionalChevron } from '@/DirectionalChevron';
import { t, useLanguage } from '@/localization';
import { currentLocale } from '@/locale-state';
import { Text } from '@/LocalizedText';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  TextInput,
  useColorScheme,
  View,
  type ViewProps,
} from 'react-native';
import { activeFilters } from '@/activity-filters';
import { ConnectionState } from '@/ConnectionState';
import { ActivityFiltersSheet } from '@/ActivityFiltersSheet';
import { CategoryPickerSheet } from '@/CategoryPickerSheet';
import { useActivityTransactions, useMoneyData, type ActivityCriteria } from '@/MoneyData';
import { formatMoney } from '@/money';
import type { Transaction } from '@/fixtures';
import { categoryMarkColor, useAppColors } from '@/theme';
import { categoryLabel, fixtureCategoryKey } from '@/translations';

export default function ActivityScreen() {
  return <ActivityList />;
}

export function ActivityList({ initial }: { initial?: ActivityCriteria }) {
  const colors = useAppColors();
  const { language } = useLanguage();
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
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState<'ai' | 'manual' | null>(null);
  const [bulkCategoryVisible, setBulkCategoryVisible] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const searchBar = useRef<TextInput>(null);
  const money = useMoneyData();
  const result = useActivityTransactions(query, 'all', criteria, true);
  const transactions = result.transactions;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allVisibleSelected =
    transactions.length > 0 && transactions.every((item) => selectedSet.has(item.id));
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

  useEffect(() => {
    setSelectedIds([]);
  }, [query, criteria]);

  useEffect(() => {
    if (!money.canMutate && selecting) {
      setSelecting(false);
      setSelectedIds([]);
    }
  }, [money.canMutate, selecting]);

  const exitSelection = () => {
    setSelecting(false);
    setSelectedIds([]);
    setBulkCategoryVisible(false);
  };

  const toggleSelection = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
    void Haptics.selectionAsync().catch(() => {});
  };

  const toggleSelectAll = () => {
    setSelectedIds(allVisibleSelected ? [] : transactions.map((item) => item.id));
    void Haptics.selectionAsync().catch(() => {});
  };

  const MOBILE_CATEGORIZE_BATCH_LIMIT = 50;

  const categorizeSelectedWithAi = async () => {
    if (!selectedIds.length || bulkBusy || !money.canMutate) return;
    const targets = [...new Set(selectedIds)];
    setBulkBusy('ai');
    setBulkMessage(null);
    let totalCategorized = 0;
    const completedIds = new Set<string>();
    try {
      for (let offset = 0; offset < targets.length; offset += MOBILE_CATEGORIZE_BATCH_LIMIT) {
        const batch = targets.slice(offset, offset + MOBILE_CATEGORIZE_BATCH_LIMIT);
        const outcome = await money.categorizeTransactions(batch);
        totalCategorized += outcome.categorized;
        for (const id of batch) completedIds.add(id);
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      exitSelection();
      setBulkMessage({
        kind: 'success',
        text: t('categorizedCount', { count: totalCategorized }),
      });
    } catch (cause) {
      if (completedIds.size > 0) {
        setSelectedIds(targets.filter((id) => !completedIds.has(id)));
      }
      const reason = cause instanceof Error ? cause.message : t('categorizationFailed');
      setBulkMessage({
        kind: 'error',
        text:
          completedIds.size > 0
            ? `${t('categorizedCount', { count: totalCategorized })} ${reason}`
            : reason,
      });
    } finally {
      setBulkBusy(null);
    }
  };

  const applyBulkCategory = async (category: string) => {
    setBulkCategoryVisible(false);
    if (!selectedIds.length || bulkBusy || !money.canMutate) return;
    const targets = transactions.filter((item) => selectedSet.has(item.id));
    if (!targets.length) return;
    setBulkBusy('manual');
    setBulkMessage(null);
    let updated = 0;
    try {
      for (const item of targets) {
        await money.saveTransaction(item.id, { category }, item.resourceVersion);
        updated += 1;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      exitSelection();
      setBulkMessage({
        kind: 'success',
        text: t('categorizedCount', { count: updated }),
      });
    } catch (cause) {
      setBulkMessage({
        kind: 'error',
        text: cause instanceof Error ? cause.message : t('thisTransactionCouldNotBeSaved'),
      });
    } finally {
      setBulkBusy(null);
    }
  };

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
    <SafeAreaView
      edges={initial ? [] : ['top']}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <SectionList
        CellRendererComponent={ActivityCell}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={[styles.content, selecting && styles.contentSelecting]}
        contentInsetAdjustmentBehavior="automatic"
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
            tintColor={colors.accent}
          />
        }
        ListHeaderComponent={
          <View>
            {!initial && (
              <View style={styles.titleRow}>
                <Text accessibilityRole="header" style={[styles.pageTitle, { color: colors.text }]}>
                  {t('activity')}
                </Text>
                {money.canMutate && (transactions.length > 0 || selecting) ? (
                  <View style={styles.headerActions}>
                    {selecting && transactions.length > 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={bulkBusy !== null}
                        onPress={toggleSelectAll}
                        style={({ pressed }) => [
                          styles.headerActionButton,
                          {
                            opacity: bulkBusy !== null ? 0.45 : pressed ? 0.65 : 1,
                          },
                        ]}
                        testID="activity-select-all"
                      >
                        <Text
                          maxFontSizeMultiplier={1.35}
                          style={[styles.headerActionText, { color: colors.accent }]}
                        >
                          {allVisibleSelected ? t('deselectAll') : t('selectAll')}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      disabled={bulkBusy !== null}
                      onPress={() => {
                        if (selecting) exitSelection();
                        else {
                          setBulkMessage(null);
                          setSelecting(true);
                        }
                      }}
                      style={({ pressed }) => [
                        styles.headerActionButton,
                        {
                          opacity: bulkBusy !== null ? 0.45 : pressed ? 0.65 : 1,
                        },
                      ]}
                      testID="activity-toggle-select"
                    >
                      <Text
                        maxFontSizeMultiplier={1.35}
                        style={[styles.headerActionText, { color: colors.accent }]}
                      >
                        {selecting ? t('done') : t('select')}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            )}
            <View
              style={[
                styles.searchRow,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.separator,
                },
              ]}
            >
              <SymbolView name="magnifyingglass" size={16} tintColor={colors.tertiary} />
              <TextInput
                ref={searchBar}
                accessibilityLabel={t('merchantCategoryOrAccount')}
                clearButtonMode="while-editing"
                onChangeText={setQuery}
                placeholder={t('merchantCategoryOrAccount')}
                placeholderTextColor={colors.tertiary}
                returnKeyType="search"
                style={[
                  styles.searchInput,
                  {
                    color: colors.text,
                    textAlign: language === 'he' ? 'right' : 'left',
                    writingDirection: language === 'he' ? 'rtl' : 'ltr',
                  },
                ]}
                value={query}
              />
              <View style={[styles.searchDivider, { backgroundColor: colors.separator }]} />
              <Pressable
                accessibilityLabel={
                  advancedFilters ? t('filtersCount', { count: advancedFilters }) : t('filters')
                }
                accessibilityRole="button"
                onPress={() => {
                  searchBar.current?.blur();
                  setFiltersVisible(true);
                }}
                style={({ pressed }) => [styles.filter, { opacity: pressed ? 0.55 : 1 }]}
                testID="activity-open-filters"
              >
                <View
                  style={[
                    styles.filterIcon,
                    advancedFilters > 0 && { backgroundColor: colors.accent },
                  ]}
                >
                  <SymbolView
                    name="slider.horizontal.3"
                    size={20}
                    tintColor={advancedFilters ? colors.onAccent : colors.accent}
                  />
                </View>
              </Pressable>
            </View>
            <View style={styles.chips}>
              {(advancedFilters ? filters : shortcuts).map((item) => {
                const active = 'clear' in item;
                return (
                  <Pressable
                    key={item.key}
                    accessibilityRole="button"
                    accessibilityLabel={
                      active ? t('removeActivityFilter', { filter: item.label }) : item.label
                    }
                    testID={`activity-${active ? 'remove' : 'quick'}-${item.key}`}
                    onPress={() =>
                      setCriteria({
                        ...criteria,
                        ...(active ? item.clear : item.apply),
                      })
                    }
                    style={({ pressed }) => [styles.chipTarget, { opacity: pressed ? 0.6 : 1 }]}
                  >
                    <View
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.accentSoft : colors.surface,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.chipLabel, { color: active ? colors.accent : colors.text }]}
                      >
                        {item.label}
                      </Text>
                      {active && <SymbolView name="xmark" size={10} tintColor={colors.accent} />}
                    </View>
                  </Pressable>
                );
              })}
              {!isUnfiltered && (
                <Pressable
                  accessibilityRole="button"
                  onPress={clearAll}
                  style={styles.chipTarget}
                  testID="activity-clear-all"
                >
                  <Text style={[styles.chipLabel, { color: colors.accent }]}>
                    {t('clearActivity')}
                  </Text>
                </Pressable>
              )}
            </View>
            {!initial && money.home.reviewCount > 0 ? (
              <Pressable
                accessibilityHint={t('opensTheReviewQueue')}
                accessibilityRole="button"
                onPress={() => router.push('/review')}
                testID="activity-start-review"
                style={({ pressed }) => [
                  styles.reviewBanner,
                  {
                    backgroundColor: colors.accentSoft,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <SymbolView name="checkmark.circle" size={20} tintColor={colors.accent} />
                <Text style={[styles.reviewBannerTitle, { color: colors.text }]}>
                  {t('reviewCount', { count: money.home.reviewCount })}
                </Text>
                <DirectionalChevron direction="forward" size={12} tintColor={colors.accent} />
              </Pressable>
            ) : null}
            {money.error ? (
              <Text style={[styles.refreshError, { color: colors.danger }]}>
                {t('couldnTRefreshPullToRetry')}
              </Text>
            ) : null}
            {bulkMessage ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setBulkMessage(null)}
                style={[
                  styles.bulkBanner,
                  {
                    backgroundColor:
                      bulkMessage.kind === 'error' ? colors.warningSoft : colors.accentSoft,
                  },
                ]}
                testID="activity-bulk-message"
              >
                <Text
                  style={[
                    styles.bulkBannerText,
                    {
                      color: bulkMessage.kind === 'error' ? colors.danger : colors.accent,
                    },
                  ]}
                >
                  {bulkMessage.text}
                </Text>
                <SymbolView
                  name="xmark"
                  size={12}
                  tintColor={bulkMessage.kind === 'error' ? colors.danger : colors.accent}
                />
              </Pressable>
            ) : null}
            {isUnfiltered ? null : (
              <Text style={[styles.summary, { color: colors.secondary }]}>
                {t('transactionCount', { count: transactions.length })}
                {result.hasMore ? '+' : ''}
              </Text>
            )}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View
            style={[
              styles.sectionHeader,
              {
                backgroundColor: colors.background,
                borderBottomColor: colors.separator,
              },
            ]}
          >
            <Text
              maxFontSizeMultiplier={1.5}
              numberOfLines={1}
              style={[styles.sectionTitle, { color: colors.text }]}
            >
              {section.title}
            </Text>
            {section.total === null ? null : (
              <Text
                maxFontSizeMultiplier={1.3}
                numberOfLines={1}
                testID={`section-total-${section.id}`}
                style={[styles.sectionTotal, { color: colors.secondary }]}
              >
                {formatMoney(section.total.value, section.total.currencyCode, true)}
              </Text>
            )}
          </View>
        )}
        renderItem={({ item, index, section }) => (
          <TransactionRow
            transaction={item}
            isLast={index === section.data.length - 1}
            selecting={selecting}
            selected={selectedSet.has(item.id)}
            onPress={() => {
              searchBar.current?.blur();
              if (selecting) {
                if (!bulkBusy) toggleSelection(item.id);
              } else {
                router.push(`/transaction/${item.id}`);
              }
            }}
            onLongPress={
              money.canMutate && !selecting
                ? () => {
                    searchBar.current?.blur();
                    setBulkMessage(null);
                    setSelecting(true);
                    setSelectedIds([item.id]);
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  }
                : undefined
            }
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty} testID="activity-empty">
            {result.loading ? <ActivityIndicator color={colors.accent} /> : null}
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {result.loading
                ? t('loadingActivity')
                : result.error
                  ? t('couldnTLoadActivity')
                  : isUnfiltered
                    ? t('noTransactionsYet')
                    : t('noMatchingTransactions')}
            </Text>
            <Text style={[styles.emptyText, { color: colors.secondary }]}>
              {result.error ??
                (result.loading
                  ? t('readingTransactionsFromYourMac')
                  : isUnfiltered
                    ? t('newActivityWillAppearAfterYourMacSyncs')
                    : t('clearSearchOrChooseAnotherFilter'))}
            </Text>
          </View>
        }
        ListFooterComponent={
          result.loadingMore ? (
            <ActivityIndicator color={colors.accent} style={styles.loadingMore} />
          ) : result.error && transactions.length && result.hasMore ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => result.loadMore()}
              style={({ pressed }) => [styles.retryMore, { opacity: pressed ? 0.62 : 1 }]}
            >
              <Text style={[styles.retryMoreText, { color: colors.accent }]}>
                {t('tryLoadingMore')}
              </Text>
            </Pressable>
          ) : null
        }
      />
      {selecting ? (
        <View
          style={[
            styles.selectionBar,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.separator,
            },
          ]}
          testID="activity-selection-bar"
        >
          <Text
            maxFontSizeMultiplier={1.35}
            style={[styles.selectionCount, { color: colors.secondary }]}
          >
            {t('selectedCount', { count: selectedIds.length })}
          </Text>
          <View style={styles.selectionActions}>
            <Pressable
              accessibilityRole="button"
              disabled={!selectedIds.length || bulkBusy !== null}
              onPress={() => setBulkCategoryVisible(true)}
              style={({ pressed }) => [
                styles.secondaryAction,
                {
                  backgroundColor: colors.surfaceSoft,
                  borderColor: colors.separator,
                  opacity: !selectedIds.length || bulkBusy !== null ? 0.45 : pressed ? 0.72 : 1,
                },
              ]}
              testID="activity-bulk-category"
            >
              <Text
                maxFontSizeMultiplier={1.35}
                style={[styles.secondaryActionText, { color: colors.text }]}
              >
                {t('setCategory')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!selectedIds.length || bulkBusy !== null}
              onPress={() => void categorizeSelectedWithAi()}
              style={({ pressed }) => [
                styles.primaryAction,
                {
                  backgroundColor: colors.accent,
                  opacity: !selectedIds.length || bulkBusy !== null ? 0.45 : pressed ? 0.78 : 1,
                },
              ]}
              testID="activity-bulk-categorize-ai"
            >
              {bulkBusy === 'ai' ? (
                <ActivityIndicator color={colors.onAccent} size="small" />
              ) : (
                <SymbolView name="sparkles" size={15} tintColor={colors.onAccent} />
              )}
              <Text
                maxFontSizeMultiplier={1.35}
                style={[styles.primaryActionText, { color: colors.onAccent }]}
              >
                {bulkBusy === 'ai' ? t('categorizing') : t('categorizeWithAi')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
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
        onClose={() => setBulkCategoryVisible(false)}
        onSelect={(category) => void applyBulkCategory(category)}
        selected=""
        title={t('changeCategory')}
        visible={bulkCategoryVisible}
      />
    </SafeAreaView>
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

function TransactionRow({
  transaction,
  isLast,
  selecting,
  selected,
  onPress,
  onLongPress,
}: {
  transaction: Transaction;
  isLast: boolean;
  selecting: boolean;
  selected: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const colors = useAppColors();
  const isDark = useColorScheme() === 'dark';
  const positive = transaction.amount > 0;
  return (
    <Pressable
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
      accessibilityLabel={[
        transaction.merchant,
        formatMoney(transaction.amount, transaction.currencyCode, true),
        categoryLabel(transaction.category),
        transaction.account,
        transaction.note ? t('note') : '',
        transaction.pending ? t('pending') : '',
        transaction.needsReview ? t('needsReview') : '',
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={selecting ? undefined : t('opensTransactionDetails')}
      onLongPress={onLongPress}
      onPress={onPress}
      testID={`transaction-${transaction.id}`}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: selected
            ? colors.accentSoft
            : pressed
              ? colors.surfaceSoft
              : colors.background,
        },
      ]}
    >
      {selecting ? (
        <View style={styles.checkWrap}>
          <SymbolView
            name={selected ? 'checkmark.circle.fill' : 'circle'}
            size={22}
            tintColor={selected ? colors.accent : colors.tertiary}
          />
        </View>
      ) : null}
      <View
        style={[
          styles.merchantMark,
          {
            backgroundColor: categoryMarkColor(
              fixtureCategoryKey(transaction.category),
              isDark,
              colors.surfaceSoft,
            ),
          },
        ]}
      >
        <Text allowFontScaling={false} style={[styles.merchantInitial, { color: colors.text }]}>
          {merchantInitial(transaction.merchant)}
        </Text>
      </View>
      <View
        style={[
          styles.rowBody,
          !isLast && {
            borderBottomColor: colors.separator,
            borderBottomWidth: StyleSheet.hairlineWidth,
          },
        ]}
      >
        <View style={styles.rowTop}>
          <Text
            maxFontSizeMultiplier={1.5}
            numberOfLines={1}
            style={[styles.merchant, { color: colors.text }]}
          >
            {transaction.merchant}
          </Text>
          <Text
            maxFontSizeMultiplier={1.4}
            numberOfLines={1}
            style={[styles.amount, { color: positive ? colors.positive : colors.text }]}
          >
            {formatMoney(transaction.amount, transaction.currencyCode, true)}
          </Text>
        </View>
        <View style={styles.rowBottom}>
          <Text
            maxFontSizeMultiplier={1.4}
            numberOfLines={1}
            style={[styles.metadata, { color: colors.secondary }]}
          >
            {categoryLabel(transaction.category)} · {transaction.account}
          </Text>
          <View style={styles.flags}>
            {transaction.note ? (
              <SymbolView name="note.text" size={13} tintColor={colors.secondary} />
            ) : null}
            {transaction.pending ? (
              <Flag label={t('pending')} color={colors.warning} background={colors.warningSoft} />
            ) : null}
            {transaction.needsReview ? (
              <Flag label={t('review')} color={colors.accent} background={colors.accentSoft} />
            ) : null}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

function Flag({ label, color, background }: { label: string; color: string; background: string }) {
  return (
    <View style={[styles.flag, { backgroundColor: background }]}>
      <Text maxFontSizeMultiplier={1.35} numberOfLines={1} style={[styles.flagText, { color }]}>
        {label}
      </Text>
    </View>
  );
}

function groupTransactions(transactions: Transaction[], currentDate: string) {
  const grouped = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const day = transaction.effectiveDate || transaction.occurredAt.slice(0, 10);
    const group = grouped.get(day) ?? [];
    group.push(transaction);
    grouped.set(day, group);
  }

  return [...grouped.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, data]) => {
      const currencies = new Set(data.map((transaction) => transaction.currencyCode));
      return {
        id: day,
        title: dayLabel(day, currentDate),
        total:
          currencies.size === 1
            ? {
                value: data.reduce((sum, transaction) => sum + transaction.amount, 0),
                currencyCode: data[0]!.currencyCode,
              }
            : null,
        data,
      };
    });
}

function dayLabel(day: string, currentDate: string) {
  if (day === currentDate) return t('today');
  const previous = new Date(`${currentDate}T12:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  if (day === previous.toISOString().slice(0, 10)) return t('yesterday');
  return new Intl.DateTimeFormat(currentLocale(), {
    month: 'short',
    day: 'numeric',
  }).format(new Date(`${day}T12:00:00Z`));
}

function merchantInitial(merchant: string) {
  return merchant.trim().charAt(0).toLocaleUpperCase();
}

const styles = StyleSheet.create({
  content: { paddingBottom: 36 },
  contentSelecting: { paddingBottom: 112 },
  titleRow: {
    marginHorizontal: 20,
    marginTop: 8,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  pageTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerActionButton: {
    minHeight: 44,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActionText: { fontSize: 15, fontWeight: '600' },
  bulkBanner: {
    minHeight: 42,
    marginHorizontal: 20,
    marginBottom: 10,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  bulkBannerText: { flex: 1, fontSize: 13.5, fontWeight: '600' },
  checkWrap: {
    width: 28,
    marginEnd: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  selectionCount: { fontSize: 13, fontWeight: '600' },
  selectionActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  secondaryAction: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionText: { fontSize: 14.5, fontWeight: '600' },
  primaryAction: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryActionText: { fontSize: 14.5, fontWeight: '700' },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 6,
    marginHorizontal: 20,
    marginBottom: 8,
  },
  chipTarget: { minHeight: 44, justifyContent: 'center', maxWidth: '100%' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 18,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  chipLabel: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  searchRow: {
    marginHorizontal: 20,
    marginBottom: 4,
    height: 48,
    paddingStart: 14,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    marginStart: 9,
    marginEnd: 4,
    height: 48,
    fontSize: 16,
  },
  searchDivider: { width: 1, height: 22 },
  filter: {
    width: 52,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewBanner: {
    minHeight: 48,
    marginHorizontal: 20,
    marginBottom: 10,
    borderRadius: 14,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reviewBannerTitle: { flex: 1, fontSize: 15, fontWeight: '600' },
  summary: { paddingHorizontal: 20, paddingBottom: 8, fontSize: 13 },
  refreshError: {
    paddingHorizontal: 20,
    paddingBottom: 8,
    fontSize: 13,
    fontWeight: '600',
  },
  sectionHeader: {
    minHeight: 44,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    flex: 1,
    minWidth: 0,
    marginEnd: 12,
    fontSize: 14,
    fontWeight: '700',
  },
  sectionTotal: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  row: { minHeight: 76, flexDirection: 'row', paddingStart: 20 },
  merchantMark: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 17,
  },
  merchantInitial: { fontSize: 16, fontWeight: '700' },
  rowBody: {
    flex: 1,
    minWidth: 0,
    marginStart: 12,
    paddingEnd: 20,
    paddingVertical: 14,
    justifyContent: 'center',
  },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  merchant: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
  },
  amount: {
    flexShrink: 0,
    textAlign: 'right',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  rowBottom: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    gap: 8,
  },
  metadata: { flex: 1, minWidth: 0, fontSize: 12.5 },
  flags: { flexDirection: 'row', gap: 5 },
  flag: {
    height: 20,
    borderRadius: 6,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flagText: { fontSize: 10.5, fontWeight: '700' },
  empty: { alignItems: 'center', paddingHorizontal: 34, paddingTop: 72 },
  emptyTitle: { fontSize: 20, fontWeight: '700' },
  emptyText: { marginTop: 8, fontSize: 15, textAlign: 'center' },
  loadingMore: { paddingVertical: 24 },
  retryMore: { minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  retryMoreText: { fontSize: 14, fontWeight: '600' },
});

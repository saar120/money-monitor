import { GroupRow } from '@/design/Group';
import { PillButton } from '@/design/PillButton';
import { Mark } from '@/design/Mark';
import { useCategoryColor } from '@/activity/category-colors';
import { SheetHeading, SheetSearch } from '@/activity/SheetControls';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from './localization';
import { categoryLabel, ownerLabel } from './translations';
import { currentLocale } from './locale-state';
import { Text } from './LocalizedText';
import DateTimePicker from '@react-native-community/datetimepicker';
import { SymbolView } from 'expo-symbols';
import { useRef, useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import type { ActivityCriteria } from './MoneyData';
import { useAppColors } from './theme';

type AccountOption = { id?: string; label: string };
type ChoiceKey = 'category' | 'account' | 'owner' | 'status' | 'direction' | 'inclusion';
type ChoiceOption = { label: string; value?: string };

function validDate(value: string | undefined) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function ActivityFiltersSheet({
  accounts,
  categories,
  currentDate,
  onApply,
  onClose,
  owners,
  value,
  visible,
}: {
  accounts: AccountOption[];
  categories: string[];
  currentDate: string;
  onApply: (value: ActivityCriteria) => void;
  onClose: () => void;
  owners: string[];
  value: ActivityCriteria;
  visible: boolean;
}) {
  const colors = useAppColors();
  const [draft, setDraft] = useState(value);
  const [picker, setPicker] = useState<ChoiceKey | null>(null);

  const [expanded, setExpanded] = useState<'startDate' | 'endDate' | null>(null);
  const [query, setQuery] = useState('');
  const colorFor = useCategoryColor();
  const { bottom } = useSafeAreaInsets();
  const wasVisible = useRef(false);
  useEffect(() => {
    if (visible && !wasVisible.current) {
      setDraft(value);
      setExpanded(null);
      setQuery('');
      setPicker(null);
    }
    wasVisible.current = visible;
  }, [value, visible]);

  const datesValid =
    validDate(draft.startDate) &&
    validDate(draft.endDate) &&
    (!draft.startDate || !draft.endDate || draft.startDate <= draft.endDate);
  const choice = picker ? choiceFor(picker, draft, categories, accounts, owners) : null;

  const selectChoice = (selected: string | undefined) => {
    if (!picker) return;
    if (picker === 'account') {
      const account = accounts.find((item) => item.label === selected);
      setDraft((current) => ({ ...current, account: selected, accountId: account?.id }));
    } else if (picker === 'category') {
      setDraft((current) => ({ ...current, category: selected, categories: undefined }));
    } else if (picker === 'inclusion') {
      setDraft((current) => ({
        ...current,
        inclusion: (selected as ActivityCriteria['inclusion']) ?? 'all',
      }));
    } else {
      setDraft((current) => ({ ...current, [picker]: selected }));
    }
    setPicker(null);
  };

  const block = [styles.block, { backgroundColor: colors.fill }];
  const normalized = query.trim().toLocaleLowerCase();
  const options = choice?.options.filter((item) =>
    item.label.toLocaleLowerCase().includes(normalized),
  );
  const active =
    draft.startDate ||
    draft.endDate ||
    draft.account ||
    draft.accountId ||
    draft.category ||
    draft.categories?.length ||
    draft.owner ||
    draft.status ||
    draft.direction ||
    draft.needsReview ||
    (draft.inclusion && draft.inclusion !== 'all');
  function choiceRow(key: ChoiceKey) {
    const { title, selected, options } = choiceFor(key, draft, categories, accounts, owners);
    const value = selected
      ? (options.find((option) => option.value === selected)?.label ?? selected)
      : t('filterAny');
    return (
      <GroupRow
        label={title}
        accessibilityLabel={title + ', ' + value}
        onPress={() => {
          setQuery('');
          setExpanded(null);
          setPicker(key);
        }}
      >
        <Text numberOfLines={2} style={[styles.value, { color: colors.muted }]}>
          {value}
        </Text>
      </GroupRow>
    );
  }
  function dateRow(field: 'startDate' | 'endDate') {
    const label = field === 'startDate' ? t('from') : t('to');
    const value = draft[field];
    const open = expanded === field;
    const date = dateFromValue(value && validDate(value) ? value : currentDate);
    return (
      <View>
        <View style={styles.dateRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            onPress={() => setExpanded(open ? null : field)}
            style={({ pressed }) => [
              styles.row,
              styles.flex,
              pressed && { backgroundColor: colors.press },
            ]}
          >
            <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
            <Text style={[styles.value, { color: colors.muted }]}>
              {value
                ? date.toLocaleDateString(currentLocale(), { dateStyle: 'medium' })
                : t('filterAny')}
            </Text>
          </Pressable>
          {value && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('clearDate', { field: label })}
              style={styles.clear}
              onPress={() => {
                setDraft((current) => ({ ...current, [field]: undefined }));
                setExpanded(null);
              }}
            >
              <SymbolView name="xmark.circle.fill" size={17} tintColor={colors.faint} />
            </Pressable>
          )}
        </View>
        {open && (
          <DateTimePicker
            locale={currentLocale()}
            display="inline"
            mode="date"
            accentColor={colors.ink}
            style={styles.calendar}
            maximumDate={dateFromValue(currentDate)}
            value={date}
            onValueChange={(_, next) => {
              if (next) setDraft((current) => ({ ...current, [field]: valueFromDate(next) }));
            }}
          />
        )}
      </View>
    );
  }
  return (
    <Modal
      allowSwipeDismissal
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="pageSheet"
      visible={visible}
    >
      <View style={[styles.flex, { backgroundColor: colors.raised }]}>
        <SheetHeading
          title={choice?.title ?? t('filterActivity')}
          onClose={onClose}
          onBack={picker ? () => setPicker(null) : undefined}
        />
        {choice && picker ? (
          <>
            {choice.options.length > 10 && (
              <SheetSearch
                label={t('searchField', { field: choice.title })}
                query={query}
                onChange={setQuery}
              />
            )}
            <FlatList
              automaticallyAdjustKeyboardInsets
              data={options}
              contentContainerStyle={styles.content}
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              keyExtractor={(item) => (item.value === undefined ? 'all' : 'value-' + item.value)}
              renderItem={({ item, index }) => {
                const selected = item.value === choice.selected;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => selectChoice(item.value)}
                    style={({ pressed }) => [
                      styles.row,
                      styles.choice,
                      index === 0 && styles.first,
                      index === (options?.length ?? 0) - 1 && styles.last,
                      { backgroundColor: pressed ? colors.press : colors.fill },
                    ]}
                  >
                    {picker === 'category' && item.value && (
                      <Mark
                        name={item.value}
                        category={item.value}
                        categoryColor={colorFor(item.value)}
                        size={32}
                      />
                    )}
                    <Text numberOfLines={2} style={[styles.label, { color: colors.ink }]}>
                      {item.label}
                    </Text>
                    {selected && <SymbolView name="checkmark" size={17} tintColor={colors.ink} />}
                  </Pressable>
                );
              }}
            />
          </>
        ) : (
          <>
            <ScrollView
              contentContainerStyle={[styles.content, styles.blocks]}
              showsVerticalScrollIndicator={false}
            >
              <View style={block}>
                {dateRow('startDate')}
                {dateRow('endDate')}
              </View>
              {!datesValid && (
                <Text style={[styles.error, { color: colors.critical }]}>
                  {t('theStartDateMustBeBeforeTheEndDate')}
                </Text>
              )}
              <View style={block}>
                {choiceRow('category')}
                {choiceRow('account')}
                {choiceRow('owner')}
              </View>
              <View style={block}>
                {choiceRow('status')}
                {choiceRow('direction')}
                {choiceRow('inclusion')}
              </View>
              <View style={block}>
                <GroupRow label={t('needsReview')}>
                  <Switch
                    accessibilityLabel={t('needsReviewOnly')}
                    onValueChange={(needsReview) =>
                      setDraft((current) => ({ ...current, needsReview: needsReview || undefined }))
                    }
                    trackColor={{ true: colors.ink }}
                    testID="activity-filter-needs-review"
                    value={Boolean(draft.needsReview)}
                  />
                </GroupRow>
              </View>
              {!!active && (
                <Pressable
                  accessibilityRole="button"
                  testID="activity-reset-filters"
                  onPress={() => {
                    setExpanded(null);
                    setDraft({ inclusion: 'all' });
                  }}
                  style={({ pressed }) => [styles.reset, { opacity: pressed ? 0.62 : 1 }]}
                >
                  <Text style={[styles.value, { color: colors.muted }]}>
                    {t('resetAllFilters')}
                  </Text>
                </Pressable>
              )}
            </ScrollView>
            <View
              style={[
                styles.footer,
                { backgroundColor: colors.raised, paddingBottom: Math.max(bottom, 16) },
              ]}
            >
              <View
                pointerEvents="none"
                style={[
                  styles.fade,
                  {
                    experimental_backgroundImage: `linear-gradient(to bottom, ${colors.raised}00, ${colors.raised} 36px)`,
                  },
                ]}
              />
              <PillButton label={t('done')} disabled={!datesValid} onPress={() => onApply(draft)} />
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}
function choiceFor(
  picker: ChoiceKey,
  draft: ActivityCriteria,
  categories: string[],
  accounts: AccountOption[],
  owners: string[],
) {
  const all = { label: t('all'), value: undefined };
  const choices: Record<ChoiceKey, { title: string; selected?: string; options: ChoiceOption[] }> =
    {
      category: {
        title: t('category'),
        selected: draft.category,
        options: [all, ...categories.map((value) => ({ label: categoryLabel(value), value }))],
      },
      account: {
        title: t('account'),
        selected: draft.account,
        options: [all, ...accounts.map(({ label }) => ({ label, value: label }))],
      },
      owner: {
        title: t('owner'),
        selected: draft.owner,
        options: [all, ...owners.map((value) => ({ label: ownerLabel(value), value }))],
      },
      status: {
        title: t('status'),
        selected: draft.status,
        options: [
          all,
          { label: t('posted'), value: 'posted' },
          { label: t('pending'), value: 'pending' },
        ],
      },
      direction: {
        title: t('filterDirection'),
        selected: draft.direction,
        options: [
          all,
          { label: t('expenses'), value: 'debit' },
          { label: t('credits'), value: 'credit' },
        ],
      },
      inclusion: {
        title: t('inReports'),
        selected: draft.inclusion === 'all' ? undefined : draft.inclusion,
        options: [
          all,
          { label: t('included'), value: 'included' },
          { label: t('excluded'), value: 'excluded' },
        ],
      },
    };
  return choices[picker];
}

function dateFromValue(value: string) {
  return new Date(`${value}T12:00:00`);
}

function valueFromDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 20, paddingBottom: 48 },
  blocks: { gap: 12 },
  block: { borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden' },
  dateRow: { flexDirection: 'row', alignItems: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 50,
    paddingStart: 18,
    paddingEnd: 14,
  },
  calendar: { alignSelf: 'center' },
  clear: { width: 44, height: 50, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, fontSize: 17, lineHeight: 22 },
  value: { flexShrink: 1, fontSize: 17, lineHeight: 22 },
  choice: { height: 52, borderCurve: 'continuous' },
  first: { borderTopStartRadius: 26, borderTopEndRadius: 26 },
  last: { borderBottomStartRadius: 26, borderBottomEndRadius: 26 },
  error: { fontSize: 15 },
  reset: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingHorizontal: 20 },
  fade: { position: 'absolute', start: 0, end: 0, top: -36, height: 36 },
});

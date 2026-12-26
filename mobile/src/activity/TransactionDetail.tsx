import DateTimePicker from '@react-native-community/datetimepicker';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { CategoryPickerSheet } from '@/CategoryPickerSheet';
import { ConnectionState } from '@/ConnectionState';
import { Figure } from '@/design/Figure';
import { GlassButton } from '@/design/GlassButton';
import { Group, GroupRow } from '@/design/Group';
import { Sticker } from '@/design/Mark';
import { PillButton } from '@/design/PillButton';
import { SheetLight } from '@/design/SheetLight';
import type { Transaction } from '@/fixtures';
import { currentLocale, t, useLanguage } from '@/localization';
import { Text } from '@/LocalizedText';
import type { TransactionUpdate } from '@/mobile-api';
import { useMoneyData, useTransaction } from '@/MoneyData';
import { MobileRequestError } from '@/request-error';
import { useAppColors } from '@/theme';
import { categoryLabel, ownerLabel } from '@/translations';
import { useCategoryColor } from './category-colors';
import { financialDate, parseFinancialDate } from './financial-date';

const drafts = new Map<string, string>();
type Field = 'category' | 'owner' | 'effectiveDate' | 'included' | 'note' | 'reviewed';

export function TransactionDetail({ id }: { id: string }) {
  const colors = useAppColors();
  const money = useMoneyData();
  const { transaction, error, loading } = useTransaction(id);
  if (money.status !== 'ready' || !money.canMutate) return <ConnectionState />;
  return (
    <View style={styles.screen}>
      {transaction ? (
        <Editor source={transaction} />
      ) : (
        <View style={styles.missing}>
          {loading ? (
            <ActivityIndicator color={colors.ink} />
          ) : (
            <Text style={[styles.merchant, { color: colors.ink }]}>
              {t('transactionUnavailable')}
            </Text>
          )}
          <Text style={{ color: colors.muted }}>
            {loading
              ? t('loadingTransactionFromYourMac')
              : (error ?? t('thisTransactionIsNoLongerAvailable'))}
          </Text>
        </View>
      )}
      <View style={styles.close}>
        <GlassButton
          icon="xmark"
          accessibilityLabel={t('close')}
          testID="transaction-close"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/activity'))}
        />
      </View>
    </View>
  );
}

function Editor({ source }: { source: Transaction }) {
  const colors = useAppColors();
  const money = useMoneyData();
  const { language } = useLanguage();
  const reduced = useReducedMotion();
  const scroll = useRef<ScrollView>(null);
  const alive = useRef(true);
  const busy = useRef(false);
  const [saving, setSaving] = useState<Field | null>(null);
  const [error, setError] = useState<string>();
  const [local, setLocal] = useState<Transaction>();
  const [retry, setRetry] = useState<Field>();
  const [categories, setCategories] = useState<string[]>();
  const [editor, setEditor] = useState<'note' | 'date'>();
  const draftKey = (money.credential?.serverId ?? money.source) + ':' + source.id;
  const [draft, setDraft] = useState(() => drafts.get(draftKey));
  const tx =
    local && (local.resourceVersion ?? 0) >= (source.resourceVersion ?? 0) ? local : source;
  const note = draft ?? tx.note ?? '';
  const changed = note.trim() !== (tx.note ?? '').trim();
  const color = useCategoryColor()(tx.category);
  const bank = tx.occurredAt.slice(0, 10);
  const date = parseFinancialDate(tx.effectiveDate || bank);
  const locale = language === 'he' ? currentLocale() : 'en-GB';
  const month = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year:
      date.getFullYear() === Number(money.home?.currentDate.slice(0, 4)) ? undefined : 'numeric',
  }).format(date);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function saveField<K extends Field>(field: K, value: TransactionUpdate[K]) {
    if (busy.current || !money.canMutate) return;
    busy.current = true;
    const update: TransactionUpdate = { [field]: value };
    const preview = field === 'reviewed' || field === 'note' ? {} : update;
    setSaving(field);
    setError(undefined);
    setLocal({ ...tx, ...preview });
    try {
      const accepted = await money.saveTransaction(tx.id, update, tx.resourceVersion);
      if (field === 'note' && drafts.get(draftKey) === note) drafts.delete(draftKey);
      if (!alive.current) return;
      setLocal(accepted);
      setRetry(undefined);
      if (field === 'note') {
        setDraft(undefined);
        setEditor(undefined);
        Keyboard.dismiss();
      }
      if (field === 'reviewed')
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      else void Haptics.selectionAsync().catch(() => {});
    } catch (cause) {
      if (!alive.current) return;
      // Keep uncertain writes for receipt replay, and rebase conflicts on the Mac's current version.
      if (cause instanceof MobileRequestError && cause.current)
        setLocal({ ...cause.current, ...preview });
      else if (
        cause instanceof MobileRequestError &&
        cause.kind === 'api' &&
        (cause.status ?? 500) < 500
      )
        setLocal(tx);
      setError(t('thisTransactionCouldNotBeSaved'));
      setRetry(field);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    } finally {
      busy.current = false;
      if (alive.current) setSaving(null);
    }
  }

  function choose(field: 'owner' | 'included', options: string[]) {
    const labels = field === 'owner' ? options.map(ownerLabel) : options;
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: t(field === 'owner' ? 'owner' : 'inReports'),
        options: [...labels, t('cancel')],
        cancelButtonIndex: labels.length,
        tintColor: colors.ink,
      },
      (index) => {
        if (!alive.current || !options[index]) return;
        if (field === 'owner') void saveField('owner', options[index]);
        else void saveField('included', index === 0);
      },
    );
  }
  async function openOptions(field: 'owner' | 'category') {
    if (busy.current) return;
    busy.current = true;
    setSaving(field);
    try {
      const options = await money.loadReviewOptions();
      if (!alive.current) return;
      if (field === 'category') setCategories(options.categories);
      else choose('owner', options.owners);
    } catch {
      if (alive.current) setError(t('categoriesCouldNotBeLoaded'));
    } finally {
      busy.current = false;
      if (alive.current) setSaving(null);
    }
  }
  function row(field: Field, value: string) {
    return {
      value: saving === field ? t('saving') : value,
      disabled: !!saving && saving !== field,
      testID: 'transaction-' + (field === 'effectiveDate' ? 'effective-date' : field),
    };
  }
  const showReview = tx.needsReview;
  return (
    <>
      <ScrollView
        ref={scroll}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="never"
        testID="transaction-detail"
        contentContainerStyle={[styles.content, { paddingBottom: showReview ? 130 : 40 }]}
      >
        <SheetLight color={color} duration={160} />
        <View style={styles.hero}>
          <Animated.View
            key={tx.category}
            entering={reduced ? undefined : FadeIn.duration(160)}
            exiting={reduced ? undefined : FadeOut.duration(160)}
          >
            <Sticker
              name={tx.merchant}
              category={tx.category}
              categoryColor={color}
              size={84}
              tilt={-5}
            />
          </Animated.View>
          <Figure
            value={tx.amount}
            currencyCode={tx.currencyCode}
            size="sheet"
            align="center"
            tone={tx.amount > 0 ? 'positive' : 'default'}
            style={styles.figure}
          />
          <Text style={[styles.merchant, { color: colors.ink }]}>{tx.merchant}</Text>
          <View style={styles.date}>
            <Text style={[styles.meta, { color: colors.muted }]}>
              {new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' })
                .format(parseFinancialDate(bank))
                .replace(',', '')}
            </Text>
            {tx.pending ? (
              <View style={styles.date}>
                <SymbolView name="clock" size={15} tintColor={colors.muted} />
                <Text style={[styles.meta, { color: colors.muted }]}>{t('pending')}</Text>
              </View>
            ) : null}
          </View>
        </View>
        {showReview ? (
          <PillButton
            label={t('checkCategory')}
            icon="sparkles"
            tint={colors.warning}
            disabled={!!saving}
            onPress={() => void openOptions('category')}
          />
        ) : null}
        <Group>
          <GroupRow
            label={t('category')}
            {...row('category', categoryLabel(tx.category))}
            dot={color}
            onPress={() => void openOptions('category')}
          />
          <GroupRow
            label={t('owner')}
            {...row('owner', ownerLabel(tx.owner))}
            onPress={() => void openOptions('owner')}
          />
          <View
            onLayout={() => {
              if (editor === 'date') scroll.current?.scrollTo({ y: 250, animated: !reduced });
            }}
          >
            <GroupRow
              label={t('reportedIn')}
              {...row('effectiveDate', month)}
              onPress={() => {
                Keyboard.dismiss();
                setEditor(editor === 'date' ? undefined : 'date');
              }}
            />
            {editor === 'date' ? (
              <DateTimePicker
                style={styles.calendar}
                locale={currentLocale()}
                display="inline"
                mode="date"
                accentColor={colors.ink}
                value={date}
                disabled={!!saving}
                onValueChange={(_, next) => {
                  setEditor(undefined);
                  const day = financialDate(next);
                  if (day !== tx.effectiveDate || retry === 'effectiveDate')
                    void saveField('effectiveDate', day);
                }}
              />
            ) : null}
          </View>
          <GroupRow
            label={t('inReports')}
            {...row('included', t(tx.included ? 'included' : 'excluded'))}
            onPress={() => choose('included', [t('included'), t('excluded')])}
          />
        </Group>
        {error ? (
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.critical }]}>
            {error}
          </Text>
        ) : null}
        <Group>
          <GroupRow label={t('account')} value={tx.account} />
          {editor === 'note' ? (
            <View style={styles.note}>
              <TextInput
                autoFocus
                multiline
                scrollEnabled={false}
                maxLength={500}
                testID="transaction-note-input"
                accessibilityLabel={t('note')}
                editable={!saving}
                placeholder={t('addNote')}
                placeholderTextColor={colors.faint}
                selectionColor={colors.ink}
                style={[
                  styles.input,
                  { color: colors.ink, writingDirection: language === 'he' ? 'rtl' : 'ltr' },
                ]}
                value={note}
                onChangeText={(value) => {
                  setDraft(value);
                  if (value === (tx.note ?? '')) drafts.delete(draftKey);
                  else drafts.set(draftKey, value);
                }}
                onBlur={() => {
                  if (!changed) setEditor(undefined);
                }}
              />
              {changed ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={!!saving}
                  testID="transaction-note-save"
                  style={styles.save}
                  onPress={() => void saveField('note', note.trim() || null)}
                >
                  <Text style={{ fontWeight: '600', color: colors.ink }}>
                    {t(saving === 'note' ? 'saving' : retry === 'note' ? 'tryAgain' : 'save')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <GroupRow
              label={t('note')}
              {...row('note', note || t('add'))}
              faint={!note}
              onPress={() => setEditor('note')}
            />
          )}
        </Group>
        <Group>
          {bank ? (
            <GroupRow
              label={t('bankDate')}
              value={new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(
                parseFinancialDate(bank),
              )}
            />
          ) : null}
          {tx.description ? <GroupRow label={t('description')} value={tx.description} /> : null}
        </Group>
      </ScrollView>
      {showReview ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.footer,
            {
              experimental_backgroundImage:
                'linear-gradient(to bottom, ' + colors.raised + '00, ' + colors.raised + ' 36px)',
            },
          ]}
        >
          <PillButton
            label={t(saving === 'reviewed' ? 'saving' : 'looksRight')}
            testID="transaction-looks-right"
            disabled={!!saving}
            onPress={() => void saveField('reviewed', true)}
          />
        </View>
      ) : null}
      <CategoryPickerSheet
        visible={!!categories}
        categories={categories ?? []}
        selected={tx.category}
        title={t('changeCategory')}
        onClose={() => setCategories(undefined)}
        onSelect={(category) => {
          setCategories(undefined);
          if (category !== tx.category || retry === 'category')
            void saveField('category', category);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  close: { position: 'absolute', top: 18, end: 16 },
  content: { paddingHorizontal: 16 },
  hero: { alignItems: 'center', paddingTop: 49.5, paddingBottom: 28 },
  figure: { marginTop: 15.5 },
  merchant: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '600',
    letterSpacing: -0.42,
    textAlign: 'center',
    marginTop: 6,
  },
  date: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  meta: { fontSize: 17, lineHeight: 22 },
  footer: {
    position: 'absolute',
    bottom: 0,
    start: 0,
    end: 0,
    paddingHorizontal: 21,
    paddingTop: 36,
    paddingBottom: 32,
  },
  error: { marginTop: 10, fontSize: 15, textAlign: 'center' },
  calendar: { alignSelf: 'center', marginBottom: 8 },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingStart: 18,
    paddingEnd: 14,
    gap: 8,
    minHeight: 50,
  },
  input: { flex: 1, fontSize: 17, paddingVertical: 12 },
  save: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
});

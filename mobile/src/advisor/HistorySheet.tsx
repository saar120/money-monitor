import { SymbolView } from 'expo-symbols';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetSearch } from '@/activity/SheetControls';
import { chatsByDay, isHebrewText } from '@/advisor-content';
import { GlassButton } from '@/design/GlassButton';
import { Text as AppText } from '@/LocalizedText';
import { t, useLanguage } from '@/localization';
import type { AdvisorSession } from '@/mobile-api';
import { useAppColors } from '@/theme';
import { textAlignment } from './direction';

export function HistorySheet({
  visible,
  onClose,
  query,
  onQuery,
  matches,
  empty,
  openId,
  onOpen,
}: {
  visible: boolean;
  onClose: () => void;
  query: string;
  onQuery: (query: string) => void;
  matches: AdvisorSession[];
  /** There is no chat at all, as opposed to none matching the search. */
  empty: boolean;
  openId: string | null;
  onOpen: (id: string) => void;
}) {
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  return (
    <Modal
      allowSwipeDismissal
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="pageSheet"
      visible={visible}
    >
      <View style={[styles.sheet, { backgroundColor: colors.raised }]}>
        <View style={styles.header}>
          <AppText
            accessibilityRole="header"
            maxFontSizeMultiplier={1.3}
            numberOfLines={1}
            style={[styles.title, { color: colors.ink }]}
          >
            {t('advisorPastChats')}
          </AppText>
          <GlassButton
            accessibilityLabel={t('advisorClosePastChats')}
            icon="xmark"
            onPress={onClose}
          />
        </View>
        {empty ? null : (
          <SheetSearch
            label={t('searchChats')}
            query={query}
            onChange={onQuery}
            testID="advisor-history-search"
          />
        )}
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) }}
        >
          {chatsByDay(matches).map((group) => (
            <View key={group.key}>
              <AppText accessibilityRole="header" style={[styles.day, { color: colors.muted }]}>
                {t(group.key)}
              </AppText>
              {group.chats.map((session) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: session.id === openId }}
                  key={session.id}
                  onPress={() => onOpen(session.id)}
                  style={({ pressed }) => [
                    styles.row,
                    pressed && { backgroundColor: colors.press },
                  ]}
                  testID={`advisor-session-${session.id}`}
                >
                  <View style={styles.text}>
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.name,
                        {
                          color: colors.ink,
                          textAlign: textAlignment(isHebrewText(session.title)),
                        },
                      ]}
                    >
                      {session.title}
                    </Text>
                    <AppText style={[styles.date, { color: colors.muted }]}>
                      {new Date(session.updatedAt).toLocaleDateString(
                        language === 'he' ? 'he-IL' : 'en-US',
                      )}
                    </AppText>
                  </View>
                  {session.id === openId ? (
                    <SymbolView
                      name="checkmark"
                      size={17}
                      weight="semibold"
                      tintColor={colors.ink}
                    />
                  ) : null}
                </Pressable>
              ))}
            </View>
          ))}
          {!matches.length ? (
            <AppText style={[styles.none, { color: colors.muted }]}>
              {empty ? t('advisorNoPastChats') : t('noMatchingChats')}
            </AppText>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    height: 64,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  title: { flex: 1, fontSize: 21, lineHeight: 26, fontWeight: '700' },
  day: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 4, fontSize: 13, fontWeight: '600' },
  row: {
    minHeight: 56,
    paddingHorizontal: 20,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  text: { flex: 1, gap: 2 },
  name: { fontSize: 17, lineHeight: 22, writingDirection: 'auto' },
  date: { fontSize: 13 },
  none: { padding: 20, fontSize: 15, textAlign: 'center' },
});

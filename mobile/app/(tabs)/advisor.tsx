import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Composer } from '@/advisor/Composer';
import { HistorySheet } from '@/advisor/HistorySheet';
import { Message } from '@/advisor/Message';
import { useAdvisorChat } from '@/advisor/useAdvisorChat';
import { ConnectionState } from '@/ConnectionState';
import { GlassButton, GlassChrome, ScaleButton } from '@/design/GlassButton';
import { useHeaderRoom } from '@/design/LightScroll';
import { Text } from '@/LocalizedText';
import { t } from '@/localization';
import { useFirstScreenReadyLayout } from '@/security/AuthGate';
import { useAppColors } from '@/theme';

const STARTERS: { key: 'askSpending' | 'askRecurring' | 'askSavings'; icon: SFSymbol }[] = [
  { key: 'askSpending', icon: 'chart.bar' },
  { key: 'askRecurring', icon: 'repeat' },
  { key: 'askSavings', icon: 'banknote' },
];
/** Content dissolves over this distance above the composer. */
const DISSOLVE = 36;
const GAP = 8;

export default function AdvisorScreen() {
  const colors = useAppColors();
  const onFirstScreenLayout = useFirstScreenReadyLayout();
  const insets = useSafeAreaInsets();
  const headerRoom = useHeaderRoom();
  const { height } = useWindowDimensions();
  const chat = useAdvisorChat();
  const [dockHeight, setDockHeight] = useState(52);
  // Follows the keyboard frame by frame on the UI thread. The tab bar is already in the inset.
  const keyboard = useAnimatedKeyboard();
  const aboveKeyboard = useAnimatedStyle(() => ({
    marginBottom: Math.max(0, keyboard.height.value - insets.bottom),
  }));

  if (chat.status !== 'ready' || (chat.source !== 'fixture' && !chat.credential))
    return <ConnectionState />;

  const { busy, messages, operation, showLatest, error, input } = chat;
  const unknown = operation.kind === 'outcome-unknown';
  const dockBottom = insets.bottom + GAP;
  const follow = () => {
    if (messages.length && !showLatest)
      chat.messageScroll.current?.scrollToEnd({ animated: false });
  };

  return (
    <View
      onLayout={onFirstScreenLayout}
      style={[styles.page, { backgroundColor: colors.canvas }]}
      testID="advisor-screen"
    >
      <Animated.View style={[styles.page, aboveKeyboard]}>
        <ScrollView
          ref={chat.messageScroll}
          style={styles.page}
          contentContainerStyle={[
            styles.messages,
            { paddingTop: headerRoom + GAP, paddingBottom: dockBottom + dockHeight + 24 },
          ]}
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={() => {
            chat.readingHistory.current = true;
          }}
          scrollEventThrottle={32}
          onScroll={({ nativeEvent: event }) => {
            if (!chat.readingHistory.current) return;
            const gap =
              event.contentSize.height - event.contentOffset.y - event.layoutMeasurement.height;
            chat.setShowLatest(gap > 48);
          }}
          onContentSizeChange={follow}
          onLayout={follow}
          testID="advisor-messages"
        >
          {chat.loading ? <ActivityIndicator color={colors.ink} /> : null}
          {!chat.loading && !messages.length ? (
            <View style={{ paddingTop: height * 0.1 }}>
              <Text accessibilityRole="header" style={[styles.emptyTitle, { color: colors.ink }]}>
                {t('advisorWhatToUnderstand')}
              </Text>
              {!input.trim() && !busy && (
                <View style={styles.starters}>
                  {STARTERS.map(({ key, icon }) => (
                    <Pressable
                      key={key}
                      accessibilityLabel={t(key)}
                      accessibilityRole="button"
                      testID={`advisor-${key}`}
                      onPress={() => {
                        chat.setInput(t(key));
                        chat.composer.current?.focus();
                      }}
                      style={({ pressed }) => [
                        styles.starter,
                        pressed && { backgroundColor: colors.press },
                      ]}
                    >
                      <SymbolView name={icon} size={20} tintColor={colors.ink} />
                      <Text style={[styles.starterText, { color: colors.ink }]}>{t(key)}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ) : null}
          {messages.map((message, index) => (
            <Message
              key={`${index}-${message.timestamp}`}
              message={message}
              writing={busy && !!message.provisional && index === messages.length - 1}
            />
          ))}
          {busy && chat.statusText && !messages.at(-1)?.provisional ? (
            <Working text={chat.statusText} />
          ) : null}
        </ScrollView>

        <View
          pointerEvents="none"
          style={[
            styles.fade,
            {
              height: dockBottom + dockHeight + DISSOLVE,
              experimental_backgroundImage: `linear-gradient(to bottom, ${colors.canvas}00, ${colors.canvas} ${DISSOLVE}px)`,
            },
          ]}
        />

        {showLatest && messages.length > 0 && (
          <View
            pointerEvents="box-none"
            style={[styles.latest, { bottom: dockBottom + dockHeight + GAP }]}
          >
            <ScaleButton
              accessibilityLabel={t('latestReply')}
              hitSlop={4}
              onPress={() => {
                chat.followLatest();
                chat.messageScroll.current?.scrollToEnd({ animated: true });
              }}
              testID="advisor-latest"
            >
              <GlassChrome style={styles.latestGlass}>
                <SymbolView name="arrow.down" size={17} tintColor={colors.ink} />
              </GlassChrome>
            </ScaleButton>
          </View>
        )}

        <View
          onLayout={(event) => setDockHeight(event.nativeEvent.layout.height)}
          style={[styles.dock, { bottom: dockBottom }]}
        >
          {error || unknown ? (
            <View style={styles.notice}>
              <Text
                numberOfLines={3}
                style={[styles.error, { color: colors.warning }]}
                testID={error ? 'advisor-error' : undefined}
              >
                {error}
              </Text>
              {unknown ? (
                <Pressable accessibilityRole="button" hitSlop={12} onPress={chat.retry}>
                  <Text style={[styles.retry, { color: colors.ink }]}>{t('tryAgain')}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <Composer
            inputRef={chat.composer}
            value={input}
            onChange={chat.setInput}
            onSend={() => void chat.send()}
            editable={!busy}
            canSend={!!input.trim() && !busy && !!chat.credential && !unknown}
            hebrew={chat.chatHebrew}
          />
        </View>
      </Animated.View>

      <View
        pointerEvents="none"
        style={[
          styles.topFade,
          {
            height: headerRoom + 4,
            experimental_backgroundImage: `linear-gradient(to bottom, ${colors.canvas} ${headerRoom - 26}px, ${colors.canvas}00)`,
          },
        ]}
      />
      <View pointerEvents="box-none" style={[styles.header, { top: insets.top }]}>
        <GlassButton
          accessibilityLabel={t('advisorPastChats')}
          disabled={busy}
          icon="clock.arrow.circlepath"
          onPress={chat.openHistory}
          testID="advisor-history"
        />
        <GlassButton
          accessibilityLabel={t('advisorNewChat')}
          disabled={busy}
          icon="square.and.pencil"
          onPress={chat.newChat}
          testID="advisor-new-chat"
        />
      </View>

      <HistorySheet
        visible={chat.historyOpen}
        onClose={() => chat.setHistoryOpen(false)}
        query={chat.historyQuery}
        onQuery={chat.setHistoryQuery}
        matches={chat.matches}
        empty={!chat.sessions.length}
        openId={chat.activeId ?? (chat.source === 'fixture' && messages.length ? 'fixture' : null)}
        onOpen={(id) => void chat.openSession(id)}
      />
    </View>
  );
}

/** What the Mac is doing, beside a slowly breathing glyph. */
function Working({ text }: { text: string }) {
  const { muted } = useAppColors();
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (!reduced) opacity.set(withRepeat(withTiming(0.3, { duration: 900 }), -1, true));
  }, [opacity, reduced]);
  const breathing = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <View accessibilityLiveRegion="polite" style={styles.working}>
      <Animated.View style={breathing}>
        <SymbolView name="sparkles" size={17} tintColor={muted} />
      </Animated.View>
      <Text numberOfLines={1} style={[styles.workingText, { color: muted }]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  messages: { flexGrow: 1, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  starters: { marginTop: 24, marginHorizontal: -20 },
  starter: {
    minHeight: 56,
    paddingHorizontal: 20,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  starterText: { flex: 1, fontSize: 17, lineHeight: 22 },
  working: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 28 },
  workingText: { flexShrink: 1, fontSize: 15, lineHeight: 20, writingDirection: 'auto' },
  fade: { position: 'absolute', start: 0, end: 0, bottom: 0 },
  topFade: { position: 'absolute', start: 0, end: 0, top: 0 },
  latest: { position: 'absolute', start: 0, end: 0, alignItems: 'center' },
  latestGlass: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  dock: { position: 'absolute', start: 0, end: 0 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  error: { flex: 1, fontSize: 13, lineHeight: 18 },
  retry: { fontSize: 15, fontWeight: '600' },
  header: {
    position: 'absolute',
    end: 20,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});

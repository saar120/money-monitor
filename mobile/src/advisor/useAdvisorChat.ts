import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { AppState, Settings, type ScrollView, type TextInput } from 'react-native';
import { useMoneyData } from '@/MoneyData';
import { isHebrewText } from '@/advisor-content';
import { t, useLanguage } from '@/localization';
import { formatUnsignedMoney } from '@/money';
import {
  createAdvisorSession,
  getAdvisorReply,
  getAdvisorSession,
  listAdvisorSessions,
  streamAdvisorReply,
  type AdvisorChart,
  type AdvisorMessage,
  type AdvisorSession,
} from '@/mobile-api';
import { MobileRequestError } from '@/request-error';

import { hebrewFixtureCategories } from '@/translations';

/**
 * The Advisor conversation: chats, sending, streaming and recovery after an unknown result.
 * A question is never sent twice: while its reply is unsettled, `send` does nothing.
 */
export function useAdvisorChat() {
  const { language } = useLanguage();
  const appHebrew = language === 'he';
  const { credential, home, source, status } = useMoneyData();
  const hebrewPreview =
    source === 'fixture' && (appHebrew || Settings.get('MM_ADVISOR_HEBREW_PREVIEW') === '1');
  const [sessions, setSessions] = useState<AdvisorSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const fixtureChat = useRef<AdvisorMessage[]>([]);
  const [messages, setMessages] = useState<AdvisorMessage[]>([]);
  const [input, setInput] = useState('');
  const composer = useRef<TextInput>(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const search = historyQuery.trim().normalize('NFKC').toLocaleLowerCase();
  const matches = sessions.filter((session) =>
    session.title.normalize('NFKC').toLocaleLowerCase().includes(search),
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  type ConversationOperation =
    | { kind: 'ready' | 'opening' | 'failed-known' }
    | {
        kind: 'submitting' | 'receiving' | 'reconciling' | 'outcome-unknown';
        sessionId: string;
        replyId: string;
        question: string;
      };
  const [operation, setOperation] = useState<ConversationOperation>({ kind: 'ready' });
  const busy = ['submitting', 'receiving', 'reconciling'].includes(operation.kind);
  const loading = operation.kind === 'opening';
  const observation = useRef<AbortController | null>(null);
  const pendingReply = useRef<Extract<ConversationOperation, { replyId: string }> | null>(null);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState('');
  const messageScroll = useRef<ScrollView>(null);
  const readingHistory = useRef(false);
  const [showLatest, setShowLatest] = useState(false);
  const followLatest = () => {
    readingHistory.current = false;
    setShowLatest(false);
  };
  // MoneyData remounts us on a pairing change. Foreground refreshes keep this chat.
  const initialized = useRef(false);
  const selectionVersion = useRef(0);
  useEffect(
    () => () => {
      selectionVersion.current++;
      observation.current?.abort();
    },
    [],
  );
  const foregroundReconcile = useRef<() => void>(() => {});
  foregroundReconcile.current = () => {
    const pending = pendingReply.current;
    if (pending && credential) void reconcile(pending, selectionVersion.current);
  };
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        selectionVersion.current++;
        observation.current?.abort();
        if (pendingReply.current)
          setOperation({ ...pendingReply.current, kind: 'outcome-unknown' });
      } else foregroundReconcile.current();
    });
    return () => listener.remove();
  }, []);
  const lastUserText = messages.filter((message) => message.role === 'user').at(-1)?.content ?? '';
  const chatHebrew = input || lastUserText ? isHebrewText(input || lastUserText) : appHebrew;

  useEffect(() => {
    if (source !== 'fixture' || !home) return;
    const month = new Intl.DateTimeFormat(hebrewPreview ? 'he-IL' : 'en-US', {
      year: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(home.monthKey + '-01T12:00:00Z'));
    const points = home.categories
      .filter((item) => item.spent > 0)
      .slice(0, 5)
      .map((item) => ({
        label: hebrewPreview
          ? (hebrewFixtureCategories[item.name as keyof typeof hebrewFixtureCategories] ??
            item.name)
          : item.name,
        value: item.spent,
      }));
    fixtureChat.current = [
      {
        role: 'user',
        content: hebrewPreview
          ? `על מה הוצאתי הכי הרבה בחודש ${month}?`
          : `Where did my money go in ${month}?`,
        timestamp: 'fixture-user',
      },
      {
        role: 'assistant',
        content: points.length
          ? `${hebrewPreview ? `ההוצאה הגבוהה ביותר הייתה על ${points[0].label}: ${formatUnsignedMoney(points[0].value, home.currencyCode)}. הקישו על עמודה כדי לראות את הסכום.` : `Your largest category was ${points[0].label} at ${formatUnsignedMoney(points[0].value, home.currencyCode)}. Tap a bar to explore the amounts.`}\n\n| ${hebrewPreview ? 'קטגוריה | הוצאה' : 'Category | Spent'} |\n| --- | ---: |\n${points.map((point) => `| ${point.label} | ${formatUnsignedMoney(point.value, home.currencyCode)} |`).join('\n')}`
          : hebrewPreview
            ? `אין הוצאות לפי קטגוריה בחודש ${month}.`
            : `There is no category spending to chart for ${month}.`,
        timestamp: 'fixture-assistant',
        chart:
          points.length && home.currencyCode === 'ILS'
            ? {
                kind: 'bar',
                title: `${hebrewPreview ? 'הוצאות לפי קטגוריה' : 'Spending by category'} · ${month}`,
                currencyCode: 'ILS',
                points,
              }
            : undefined,
      },
    ];
    const date = home.currentDate + 'T12:00:00Z';
    setMessages(fixtureChat.current);
    setSessions([
      { id: 'fixture', title: fixtureChat.current[0].content, createdAt: date, updatedAt: date },
    ]);
  }, [hebrewPreview, home, source]);

  useEffect(() => {
    if (!credential || status !== 'ready' || initialized.current) return;
    let live = true;
    const version = selectionVersion.current;
    setOperation({ kind: 'opening' });
    void listAdvisorSessions(credential)
      .then(async (items) => {
        if (!live) return;
        setSessions(items);
        if (items[0] && selectionVersion.current === version) {
          const session = await getAdvisorSession(credential, items[0].id);
          if (live && selectionVersion.current === version) {
            setActiveId(items[0].id);
            setMessages(session.messages);
            const reply = session.replies?.findLast((item) => item.state === 'generating');
            if (reply)
              pendingReply.current = {
                kind: 'outcome-unknown',
                sessionId: items[0].id,
                replyId: reply.id,
                question: session.messages.at(-1)?.content ?? '',
              };
          }
        }
      })
      .catch((caught) => {
        if (live) setError(caught instanceof Error ? caught.message : 'Chats could not load.');
      })
      .finally(() => {
        if (live && selectionVersion.current === version) {
          initialized.current = true;
          setOperation(
            pendingReply.current
              ? { ...pendingReply.current, kind: 'outcome-unknown' }
              : { kind: 'ready' },
          );
        }
      });
    return () => {
      live = false;
    };
  }, [credential, status]);

  async function openSession(id: string) {
    if (source === 'fixture' && id === 'fixture') {
      followLatest();
      setHistoryOpen(false);
      setMessages(fixtureChat.current);
      return;
    }
    if (!credential || busy) return;
    initialized.current = true;
    const version = ++selectionVersion.current;
    observation.current?.abort();
    pendingReply.current = null;
    followLatest();
    setHistoryOpen(false);
    setError('');
    setOperation({ kind: 'opening' });
    try {
      const session = await getAdvisorSession(credential, id);
      if (selectionVersion.current !== version) return;
      setActiveId(id);
      setMessages(session.messages);
      const reply = session.replies?.findLast((reply) => reply.state === 'generating');
      if (reply) {
        const pending = {
          kind: 'outcome-unknown' as const,
          sessionId: id,
          replyId: reply.id,
          question: session.messages.at(-1)?.content ?? '',
        };
        pendingReply.current = pending;
        setOperation(pending);
      } else setOperation({ kind: 'ready' });
    } catch (caught) {
      if (selectionVersion.current === version) {
        setError(caught instanceof Error ? caught.message : t('advisorReplyFailed'));
        setOperation({ kind: 'failed-known' });
      }
    }
  }
  async function reconcile(pending: NonNullable<typeof pendingReply.current>, version: number) {
    if (!credential || selectionVersion.current !== version) return;
    setOperation({ ...pending, kind: 'reconciling' });
    try {
      const reply = await getAdvisorReply(credential, pending.sessionId, pending.replyId);
      if (selectionVersion.current !== version) return;
      if (reply.state === 'generating') {
        setOperation({ ...pending, kind: 'outcome-unknown' });
        return;
      }
      const session = await getAdvisorSession(credential, pending.sessionId);
      if (selectionVersion.current !== version) return;
      setMessages(session.messages);
      pendingReply.current = null;
      setOperation({ kind: reply.state === 'completed' ? 'ready' : 'failed-known' });
      if (reply.state !== 'completed') setError(t('advisorReplyFailed'));
    } catch (caught) {
      if (selectionVersion.current !== version) return;
      if (caught instanceof MobileRequestError && caught.kind === 'api' && caught.status === 404) {
        pendingReply.current = null;
        setOperation({ kind: 'failed-known' });
        setInput(pending.question);
      } else setOperation({ ...pending, kind: 'outcome-unknown' });
      setError(caught instanceof Error ? caught.message : 'Reply outcome unknown');
    }
  }
  async function send() {
    const text = input.trim();
    if (!text || busy || !credential || pendingReply.current) return;
    initialized.current = true;
    const version = ++selectionVersion.current;
    const id = activeId ?? randomUUID();
    const replyId = randomUUID();
    const pending = { kind: 'submitting' as const, sessionId: id, replyId, question: text };
    pendingReply.current = pending;
    setOperation(pending);
    followLatest();
    setInput('');
    setError('');
    const controller = new AbortController();
    observation.current = controller;
    const replyInHebrew = isHebrewText(text);
    setStatusText(replyInHebrew ? 'חושב…' : 'Thinking…');
    try {
      if (!activeId) {
        const session = await createAdvisorSession(credential, id);
        if (selectionVersion.current !== version) return;
        setActiveId(id);
        setSessions((items) => [session, ...items]);
      }
      setMessages((items) => [
        ...items,
        {
          id: `${replyId}:user`,
          provisional: true,
          role: 'user',
          content: text,
          timestamp: new Date().toISOString(),
        },
      ]);
      let response = '';
      let chart: AdvisorChart | undefined;
      await streamAdvisorReply(
        credential,
        id,
        text,
        replyId,
        (event) => {
          if (selectionVersion.current !== version) return;
          if (event.type === 'accepted') setOperation({ ...pending, kind: 'receiving' });
          if (event.type === 'status')
            setStatusText(replyInHebrew ? 'בודק נתונים…' : (event.text ?? 'Thinking…'));
          if (event.type === 'text_delta') response += event.text ?? '';
          if (event.type === 'result') response = event.text ?? response;
          if (event.type === 'chart') chart = event.chart;
          if (['text_delta', 'result', 'chart'].includes(event.type)) {
            const assistant: AdvisorMessage = {
              id: `${replyId}:assistant`,
              provisional: true,
              role: 'assistant',
              content: response,
              chart,
              timestamp: new Date().toISOString(),
            };
            setMessages((items) => [
              ...items.filter((item) => item.id !== assistant.id),
              assistant,
            ]);
          }
        },
        controller.signal,
      );
      await reconcile(pending, version);
    } catch {
      if (selectionVersion.current === version) await reconcile(pending, version);
    } finally {
      if (observation.current === controller) observation.current = null;
      if (selectionVersion.current === version) setStatusText('');
    }
  }

  function retry() {
    const pending = pendingReply.current;
    if (pending) void reconcile(pending, selectionVersion.current);
  }
  function newChat() {
    initialized.current = true;
    ++selectionVersion.current;
    followLatest();
    setActiveId(null);
    setMessages([]);
    setError('');
    observation.current?.abort();
    pendingReply.current = null;
    setOperation({ kind: 'ready' });
  }
  function openHistory() {
    setHistoryQuery('');
    setHistoryOpen(true);
  }

  return {
    activeId,
    appHebrew,
    busy,
    chatHebrew,
    composer,
    credential,
    error,
    followLatest,
    historyOpen,
    historyQuery,
    input,
    loading,
    matches,
    messageScroll,
    messages,
    newChat,
    openHistory,
    openSession,
    operation,
    readingHistory,
    retry,
    send,
    sessions,
    setHistoryOpen,
    setHistoryQuery,
    setInput,
    setShowLatest,
    showLatest,
    source,
    status,
    statusText,
  };
}

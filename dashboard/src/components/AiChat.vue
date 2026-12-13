<script setup lang="ts">
import { ref, computed, nextTick, onUnmounted } from 'vue';
import { useMediaQuery } from '@vueuse/core';
import {
  aiChatStream,
  getChatReply,
  ApiError,
  createChatSession,
  getChatSession,
  type SessionMeta,
  type ChatMessage,
} from '../api/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  ChartPie,
  Utensils,
  PiggyBank,
  Repeat2,
  Tags,
  ArrowUp,
  ArrowRight,
  LoaderCircle,
  PanelLeftClose,
  PanelLeft,
} from 'lucide-vue-next';
import MarkdownContent from './MarkdownContent.vue';
import ChatSidebar from './ChatSidebar.vue';
import AdvisorChartView from './AdvisorChartView.vue';
import { language, t } from '@/lib/language';

const messages = ref<ChatMessage[]>([]);
const input = ref('');
const drafts = new Map<string | null, string>();
type ConversationOperation =
  | { kind: 'ready' | 'failed-known' }
  | { kind: 'loading-session'; sessionId: string }
  | {
      kind: 'submitting' | 'receiving' | 'reconciling' | 'outcome-unknown';
      sessionId: string;
      replyId: string;
      question: string;
    };
const operation = ref<ConversationOperation>({ kind: 'ready' });
const loading = computed(
  () =>
    operation.value.kind === 'submitting' ||
    operation.value.kind === 'receiving' ||
    operation.value.kind === 'reconciling',
);
const sessionLoading = computed(() => operation.value.kind === 'loading-session');
const sessionLoadFailed = ref(false);
const sendFailed = computed(() => operation.value.kind === 'failed-known');
const replyUnknown = computed(() => operation.value.kind === 'outcome-unknown');
const historyPending = ref(false);
let generation = 0;
let observation: globalThis.AbortController | null = null;
onUnmounted(() => {
  generation++;
  observation?.abort();
});
const composer = ref<HTMLElement | null>(null);
const busy = computed(() => loading.value || sessionLoading.value || historyPending.value);
const status = ref('');
const chatContainer = ref<HTMLElement | null>(null);
const activeSession = ref<SessionMeta | null>(null);
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
const compact = useMediaQuery('(max-width: 700px)');
const sidebarOpen = ref(!compact.value);
const historyLabel = computed(() =>
  language.value === 'he' ? 'היסטוריית שיחות' : 'Conversation history',
);
const sidebarRef = ref<InstanceType<typeof ChatSidebar> | null>(null);

// Keep the progress indicator visible until the complete response arrives.
const isWaiting = computed(() => {
  if (!loading.value) return false;
  const last = messages.value[messages.value.length - 1];
  return !last || last.role !== 'assistant' || !last.content;
});

const suggestions = [
  { key: 'askTopCategories', icon: ChartPie },
  { key: 'askFoodComparison', icon: Utensils },
  { key: 'askSavings', icon: PiggyBank },
  { key: 'askSubscriptions', icon: Repeat2 },
  { key: 'askCategorize', icon: Tags },
] as const;

async function scrollToBottom(instant = false) {
  await nextTick();
  requestAnimationFrame(() => {
    chatContainer.value?.scrollTo({
      top: chatContainer.value.scrollHeight,
      behavior: instant || reducedMotion.value ? 'instant' : 'smooth',
    });
  });
}

// Leaves focus or a text selection the user has since moved elsewhere alone.
function focusComposer() {
  const field = composer.value?.querySelector('textarea');
  const active = document.activeElement;
  if (!field || (active !== document.body && active !== field)) return;
  if (!window.getSelection()?.isCollapsed) return;
  field.focus({ preventScroll: true });
}

function switchConversation(session: SessionMeta) {
  const previous = activeSession.value;
  if (previous?.id === session.id) return;
  if (input.value) drafts.set(previous?.id ?? null, input.value);
  input.value = drafts.get(session.id) ?? '';
  drafts.delete(session.id);
  activeSession.value = session;
}
async function selectSession(session: SessionMeta) {
  if (busy.value) return;
  const attempt = ++generation;
  const previous = operation.value;
  sessionLoadFailed.value = false;
  operation.value = { kind: 'loading-session', sessionId: session.id };
  try {
    const { session: data } = await getChatSession(session.id);
    if (attempt !== generation) return;
    switchConversation(session);
    messages.value = data.messages.map((message) => ({ ...message }));
    if (compact.value) sidebarOpen.value = false;
    const pending = data.replies
      ?.slice()
      .reverse()
      .find((reply) => reply.state === 'generating');
    operation.value = pending
      ? {
          kind: 'outcome-unknown',
          sessionId: session.id,
          replyId: pending.id,
          question: data.messages[data.messages.length - 1]?.content ?? '',
        }
      : { kind: 'ready' };
    await scrollToBottom(true);
  } catch {
    if (attempt === generation) {
      operation.value = previous;
      sessionLoadFailed.value = true;
    }
  }
}
function handleNewChat(session: SessionMeta) {
  generation++;
  observation?.abort();
  sessionLoadFailed.value = false;
  operation.value = { kind: 'ready' };
  if (compact.value) sidebarOpen.value = false;
  switchConversation(session);
  input.value = drafts.get(null) ?? '';
  drafts.delete(null);
  messages.value = [];
}
function handleDeletedSession(id: string) {
  drafts.delete(id);
  if (activeSession.value?.id !== id) return;
  generation++;
  observation?.abort();
  sessionLoadFailed.value = false;
  operation.value = { kind: 'ready' };
  activeSession.value = null;
  messages.value = [];
  input.value = drafts.get(null) ?? '';
  drafts.delete(null);
}
async function reconcile(
  pending: Extract<ConversationOperation, { replyId: string }>,
  attempt: number,
) {
  if (attempt !== generation) return;
  operation.value = { ...pending, kind: 'reconciling' };
  try {
    const { reply } = await getChatReply(pending.sessionId, pending.replyId);
    if (attempt !== generation) return;
    if (reply.state === 'generating') {
      operation.value = { ...pending, kind: 'outcome-unknown' };
      return;
    }
    const { session } = await getChatSession(pending.sessionId);
    if (attempt !== generation) return;
    activeSession.value = session.meta;
    messages.value = session.messages.map((message) => ({ ...message }));
    operation.value = { kind: reply.state === 'completed' ? 'ready' : 'failed-known' };
    if (reply.state !== 'completed') input.value = pending.question;
  } catch (cause) {
    if (attempt !== generation) return;
    if (cause instanceof ApiError && cause.status === 404) {
      messages.value = messages.value.filter((message) => message.id !== `${pending.replyId}:user`);
      input.value = pending.question;
      operation.value = { kind: 'failed-known' };
    } else operation.value = { ...pending, kind: 'outcome-unknown' };
  }
}
async function sendMessage(text?: string) {
  const question = text ?? input.value.trim();
  if (!question || busy.value || replyUnknown.value) return;
  const attempt = ++generation;
  const sessionId = activeSession.value?.id ?? crypto.randomUUID();
  const replyId = crypto.randomUUID();
  const pending = { kind: 'submitting' as const, sessionId, replyId, question };
  sessionLoadFailed.value = false;
  operation.value = pending;
  input.value = '';
  status.value = '';
  messages.value.push({
    id: `${replyId}:user`,
    role: 'user',
    content: question,
    provisional: true,
  });
  const controller = new globalThis.AbortController();
  observation?.abort();
  observation = controller;
  try {
    if (!activeSession.value) {
      const { session } = await createChatSession(sessionId);
      if (attempt !== generation) return;
      activeSession.value = session;
      void sidebarRef.value?.loadSessions();
    }
    let response = '';
    let chart: ChatMessage['chart'];
    for await (const event of aiChatStream(sessionId, question, replyId, controller.signal)) {
      if (attempt !== generation) return;
      if (event.type === 'accepted') operation.value = { ...pending, kind: 'receiving' };
      else if (event.type === 'status') status.value = event.text;
      else {
        if (event.type === 'text_delta') response += event.text;
        if (event.type === 'result') response = event.text;
        if (event.type === 'chart') chart = event.chart;
        if (event.type !== 'error') {
          const message = {
            id: `${replyId}:assistant`,
            role: 'assistant' as const,
            content: response,
            chart,
            provisional: true,
          };
          const index = messages.value.findIndex((item) => item.id === message.id);
          if (index < 0) messages.value.push(message);
          else messages.value[index] = message;
          void scrollToBottom();
        }
      }
    }
    await reconcile(pending, attempt);
    if (attempt === generation) void sidebarRef.value?.loadSessions();
  } catch {
    if (attempt !== generation) return;
    if (activeSession.value) await reconcile(pending, attempt);
    else {
      // Session creation failed before the question could be submitted.
      messages.value = messages.value.filter((message) => message.id !== `${replyId}:user`);
      input.value = question;
      operation.value = { kind: 'failed-known' };
    }
  } finally {
    if (observation === controller) observation = null;
    if (attempt === generation) {
      status.value = '';
      await scrollToBottom();
      focusComposer();
    }
  }
}
async function checkForReply() {
  const pending = operation.value;
  if ('replyId' in pending && !busy.value) await reconcile(pending, generation);
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    sendMessage();
  }
}
</script>

<template>
  <div class="advisor-workspace relative flex-1 min-h-0" @keydown.esc="sidebarOpen = false">
    <div class="absolute inset-0 flex">
      <button
        v-if="sidebarOpen && compact"
        type="button"
        class="advisor-history-backdrop"
        :aria-label="t('cancel')"
        @click="sidebarOpen = false"
      />
      <aside
        v-show="sidebarOpen"
        id="advisor-history"
        class="advisor-history flex-shrink-0 overflow-hidden"
        :aria-label="historyLabel"
      >
        <div v-if="compact" class="flex items-center justify-between px-4 pt-3">
          <span class="text-[13px] font-medium">{{ historyLabel }}</span>
          <Button
            variant="ghost"
            size="icon"
            :aria-label="t('cancel')"
            @click="sidebarOpen = false"
          >
            <PanelLeftClose class="h-4 w-4" />
          </Button>
        </div>
        <ChatSidebar
          ref="sidebarRef"
          :active-session-id="activeSession?.id"
          :busy="busy"
          @select="selectSession"
          @new-chat="handleNewChat"
          @deleted="handleDeletedSession"
          @pending="historyPending = $event"
        />
      </aside>

      <div class="flex-1 flex flex-col min-w-0">
        <header class="advisor-toolbar">
          <Button
            variant="ghost"
            size="icon"
            :aria-label="historyLabel"
            :title="historyLabel"
            :aria-expanded="sidebarOpen"
            aria-controls="advisor-history"
            @click="sidebarOpen = !sidebarOpen"
          >
            <PanelLeftClose v-if="sidebarOpen" class="h-4 w-4" />
            <PanelLeft v-else class="h-4 w-4" />
          </Button>
          <span class="advisor-conversation-title" :title="activeSession?.title">
            {{ activeSession?.title || t('newChat') }}
          </span>
        </header>

        <div class="advisor-conversation flex-1 overflow-hidden flex flex-col min-h-0">
          <p v-if="sessionLoadFailed" class="advisor-session-error" role="alert">
            {{
              language === 'he'
                ? 'לא ניתן לפתוח את השיחה. נסו שוב.'
                : 'Could not open the conversation. Please try again.'
            }}
          </p>
          <div ref="chatContainer" class="chat-messages flex-1 overflow-y-auto">
            <section v-if="messages.length === 0" class="advisor-welcome">
              <h2>{{ t('askAboutFinances') }}</h2>
              <div class="advisor-suggestions workspace-surface">
                <button
                  v-for="{ key, icon } in suggestions"
                  :key="key"
                  type="button"
                  class="advisor-suggestion"
                  :disabled="busy || replyUnknown"
                  @click="sendMessage(t(key))"
                >
                  <component
                    :is="icon"
                    :size="19"
                    class="shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  /><span class="flex-1">{{ t(key) }}</span>
                  <ArrowRight
                    class="advisor-suggestion-arrow h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </section>

            <article
              v-for="(msg, i) in messages"
              :key="i"
              class="advisor-message"
              :class="msg.role === 'user' ? 'advisor-message-user' : 'advisor-message-answer'"
            >
              <p class="advisor-message-author">
                {{ msg.role === 'assistant' ? t('advisor') : language === 'he' ? 'אתם' : 'You' }}
              </p>
              <div class="advisor-message-body">
                <template v-if="msg.role === 'assistant'">
                  <MarkdownContent v-if="msg.content" :content="msg.content" />
                  <AdvisorChartView v-if="msg.chart" :chart="msg.chart" />
                </template>
                <div v-else class="whitespace-pre-wrap" dir="auto">{{ msg.content }}</div>
              </div>
            </article>

            <div v-if="isWaiting" class="advisor-waiting" role="status">
              <LoaderCircle class="advisor-loading h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{{
                status || (language === 'he' ? 'בודק את הנתונים…' : 'Reviewing your finances…')
              }}</span>
            </div>
            <div v-if="loading && !isWaiting && status" class="advisor-waiting" role="status">
              {{ status }}
            </div>
          </div>

          <div ref="composer" class="advisor-composer">
            <div class="advisor-composer-inner">
              <div v-if="sendFailed" class="ledger-notice advisor-send-error" role="alert">
                {{ t('advisorFailed') }}
                <button type="button" @click="sendMessage()">{{ t('tryAgain') }}</button>
                <RouterLink to="/settings">{{ t('settings') }}</RouterLink>
              </div>
              <div
                v-if="replyUnknown && activeSession"
                class="ledger-notice advisor-send-error"
                role="alert"
              >
                {{ t('advisorFailed') }}
                <button type="button" @click="checkForReply">
                  {{ t('retry') }}
                </button>
              </div>
              <div class="advisor-input-wrap">
                <Textarea
                  v-model="input"
                  :aria-label="t('askAboutFinances')"
                  :placeholder="
                    language === 'he' ? 'שאלו על הכספים שלכם…' : 'Ask about your finances…'
                  "
                  class="advisor-input"
                  rows="1"
                  :disabled="busy || replyUnknown"
                  @keydown="handleKeydown"
                />
                <Button
                  variant="filled"
                  size="icon"
                  :aria-label="language === 'he' ? 'שליחת הודעה' : 'Send message'"
                  :disabled="busy || replyUnknown || !input.trim()"
                  class="advisor-send"
                  @click="sendMessage()"
                >
                  <ArrowUp class="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.advisor-history {
  width: 240px;
  border-inline-end: 1px solid var(--separator);
  background: var(--bg-secondary);
}
.advisor-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  min-height: 61px;
  padding: 12px 24px;
  border-bottom: 1px solid var(--separator);
}
.advisor-conversation-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
}
.advisor-session-error {
  padding: 12px 32px;
  color: var(--destructive);
  font-size: 13px;
}
.advisor-conversation {
  background: var(--bg-primary);
}
.chat-messages {
  padding: 32px;
  scrollbar-gutter: stable;
}
.chat-messages > *,
.advisor-composer-inner {
  width: min(100%, 720px);
  margin-inline: auto;
}
.advisor-welcome {
  padding-block: clamp(16px, 5vh, 56px) 24px;
}
.advisor-message-author {
  margin-bottom: 10px;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 600;
}
.advisor-welcome h2 {
  max-width: 24ch;
  font-size: clamp(24px, 2.5vw, 30px);
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.025em;
  text-wrap: balance;
}
.advisor-suggestions {
  margin-top: 24px;
  overflow: hidden;
}
.advisor-suggestion + .advisor-suggestion {
  border-top: 1px solid var(--separator);
}
.advisor-suggestion {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  width: 100%;
  min-height: 56px;
  padding: 14px 18px;
  color: var(--text-primary);
  font-size: 14px;
  line-height: 1.5;
  text-align: start;
  transition:
    color 150ms,
    background 150ms;
}
.advisor-suggestion:hover {
  background: var(--row-hover);
  color: var(--accent);
}
.advisor-suggestion:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.advisor-suggestion-arrow {
  color: var(--text-tertiary);
}
[dir='rtl'] .advisor-suggestion-arrow {
  transform: rotate(180deg);
}
.advisor-message {
  margin-bottom: 32px;
}
.advisor-message-user {
  padding: 16px 20px;
  border-radius: var(--panel-radius);
  background: var(--bg-secondary);
}
.advisor-message-answer {
  padding: 0 20px;
}
.advisor-message-body {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 14px;
  line-height: 1.75;
}
.advisor-message-body :deep(.markdown-content) {
  overflow-x: auto;
}
.advisor-message-body :deep(ul),
.advisor-message-body :deep(ol) {
  padding-inline-start: 1.25em;
  padding-inline-end: 0;
}
.advisor-message-body :deep(th) {
  text-align: start;
  text-transform: none;
  letter-spacing: normal;
}
.advisor-message-body :deep(blockquote) {
  border-left: 0;
  border-inline-start: 2px solid var(--separator);
  padding-inline-start: 12px;
  padding-inline-end: 0;
}
.advisor-waiting {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-inline: 20px;
  color: var(--text-secondary);
  font-size: 13px;
}
.advisor-loading {
  animation: advisor-spin 1.5s linear infinite;
}
.advisor-composer {
  flex-shrink: 0;
  padding: 12px 32px 24px;
  background: var(--bg-primary);
}
.advisor-send-error {
  margin-bottom: 12px;
}
.advisor-send-error a {
  color: var(--accent);
  font-weight: 700;
}
.advisor-input-wrap {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--separator);
  border-radius: var(--overlay-radius);
  background: var(--surface);
  transition:
    border-color 150ms,
    box-shadow 150ms;
}
.advisor-input-wrap:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-15);
}
.advisor-input {
  min-width: 0;
  field-sizing: content;
  min-height: 36px;
  max-height: 160px;
  resize: none;
  border: 0;
  border-radius: 0;
  padding: 7px 4px;
  background: transparent;
  font-size: 14px;
  line-height: 1.6;
  box-shadow: none;
}
.advisor-send {
  flex-shrink: 0;
  width: 36px;
  height: 36px;
}
@media (max-width: 900px) {
  .advisor-history {
    width: 210px;
  }
}
@media (max-width: 700px) {
  .advisor-history-backdrop {
    position: absolute;
    inset: 0;
    z-index: 10;
    background: #0d1d3652;
  }
  .advisor-history {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    z-index: 11;
    width: min(280px, calc(100% - 32px));
    display: flex;
    flex-direction: column;
    box-shadow: var(--shadow-lg);
  }
  .advisor-history > :last-child {
    flex: 1;
    min-height: 0;
  }
  .advisor-toolbar {
    padding: 10px 16px;
  }
  .chat-messages {
    padding: 20px 16px;
  }
  .advisor-message-answer {
    padding-inline: 4px;
  }
  .advisor-composer {
    padding: 12px 16px;
  }
}
@keyframes advisor-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .advisor-loading {
    animation: none;
  }
}
</style>

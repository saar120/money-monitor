export interface AdvisorChart {
  title: string;
  /** In the order shown, with amounts in shekels. */
  points: { label: string; value: number }[];
}

export interface AdvisorMessage {
  from: 'user' | 'advisor';
  /** Without the table and the chart. Line breaks are kept for questions. */
  text: string;
  /** Rows of the table in an answer, heading first. */
  table: string[][];
  chart: AdvisorChart | null;
}

/**
 * `answering`: a reply is on its way. `failed`: there will be no reply, the question can be asked
 * again. `unresolved`: the question was sent, but this window does not know yet what became of it.
 */
export type AdvisorState = 'ready' | 'answering' | 'unresolved' | 'failed';
export type AdvisorActivity = 'thinking' | 'net-worth' | 'other';

export interface AdvisorDriver {
  open(): Promise<void>;
  messages(): Promise<AdvisorMessage[]>;
  state(): Promise<AdvisorState>;
  /** What the Advisor is doing while answering, or `null` when idle. */
  activity(): Promise<AdvisorActivity | null>;

  /** Types a question and sends it. */
  ask(question: string): Promise<void>;
  /** Replaces the text that was not sent yet. */
  write(text: string): Promise<void>;
  /** Continues the text on a new line, without sending. */
  writeNextLine(text: string): Promise<void>;
  /** Sends what is written, with the keyboard. */
  send(): Promise<void>;
  /** The text that was not sent yet. */
  draft(): Promise<string>;
  /** Questions offered in an empty chat. */
  suggestions(): Promise<string[]>;
  askSuggestion(question: string): Promise<void>;

  /** Asks again after `failed`. */
  retry(): Promise<void>;
  /** Looks for the reply again while `unresolved`, without asking a second time. */
  checkForReply(): Promise<void>;
  /** Follows the way to the AI settings offered after `failed`. */
  openAiSettings(): Promise<void>;

  /** Titles of saved chats, the last used first. */
  chats(): Promise<string[]>;
  /** The title of the open chat, or `null` when it was not saved yet. */
  currentChat(): Promise<string | null>;
  newChat(): Promise<void>;
  openChat(title: string): Promise<void>;
  /** Deletes a chat and confirms it. */
  deleteChat(title: string): Promise<void>;
  /** The error shown for the list of chats, for a chat that did not open or was not deleted. */
  chatError(): Promise<string | null>;
  /** Loads the list of chats again after it failed. */
  retryChats(): Promise<void>;
}

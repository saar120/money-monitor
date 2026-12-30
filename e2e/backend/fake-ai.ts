import { registerFauxProvider } from '@earendil-works/pi-ai/compat';
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
  type FauxResponseFactory,
} from '@earendil-works/pi-ai/providers/faux';

/** Categories the fake model gives to purchases it is asked to categorize. */
const knownMerchants: [RegExp, string][] = [
  [/bakery|kiosk|coffee/i, 'cafe-bar'],
  [/cinema/i, 'entertainment'],
  [/market/i, 'groceries'],
  [/airport/i, 'public-transport'],
  [/flowers/i, 'gifts'],
];

export const ADVISOR_ANSWER = 'Groceries are your largest flexible category this month.';

/** A merchant can put anything in its name, so an answer can carry it too. */
const UNSAFE_ANSWER = `Safe **words** <img src="/icon-192.png" onload="document.body.remove()">

<script>document.body.remove()</script>
`;

/**
 * Replaces only the model. The real agent, tools, charts, streaming and storage still run.
 * What it says depends on the question: "chart" and "trend" call the chart tool first, "fail" errors,
 * "fail once" errors only the first time, and "markup" answers with HTML that must never run.
 */
export function installFakeModel() {
  let gate = Promise.withResolvers<void>();
  gate.resolve();
  let toolGate = Promise.withResolvers<void>();
  toolGate.resolve();
  let failCategorize = false;
  const failedOnce = new Set<string>();

  const respond: FauxResponseFactory = async (context) => {
    faux.appendResponses([respond]);
    const last = context.messages.at(-1);
    const text = last ? textOf(last.content) : '';
    if (text.startsWith('Categorize these transactions:')) {
      if (failCategorize)
        return fauxAssistantMessage([], {
          stopReason: 'error',
          errorMessage: 'Categorizer unavailable',
        });
      return fauxAssistantMessage(JSON.stringify(categorize(text)));
    }

    await gate.promise;
    if (last?.role === 'toolResult') {
      await toolGate.promise;
      return fauxAssistantMessage(answer());
    }
    if (/\bfail\b/i.test(text) && !failedOnce.has(text)) {
      if (/\bfail once\b/i.test(text)) failedOnce.add(text);
      return fauxAssistantMessage([], {
        stopReason: 'error',
        errorMessage: 'Fake provider overloaded',
      });
    }
    if (/\bnet worth\b/i.test(text))
      return fauxAssistantMessage([fauxToolCall('get_net_worth', {})], {
        stopReason: 'toolUse',
      });
    const kind = /\btrend\b/i.test(text)
      ? 'spending_trend'
      : /\bchart\b/i.test(text) && 'category_spending';
    if (kind)
      return fauxAssistantMessage([fauxToolCall('show_financial_chart', { kind })], {
        stopReason: 'toolUse',
      });
    if (/\bmarkup\b/i.test(text)) return fauxAssistantMessage([fauxText(UNSAFE_ANSWER)]);
    return fauxAssistantMessage(answer());
  };
  const faux = registerFauxProvider({ api: 'anthropic-messages', provider: 'anthropic' });
  faux.setResponses([respond]);

  return {
    /** Keeps the next answers waiting, so a spec can look at the app while a reply is running. */
    hold() {
      gate = Promise.withResolvers();
    },
    release() {
      gate.resolve();
    },
    /** Keeps the answer after a tool call waiting, so a spec can read the live tool status. */
    holdAfterTool() {
      toolGate = Promise.withResolvers();
    },
    releaseAfterTool() {
      toolGate.resolve();
    },
    /** Makes the next batch categorization fail as if the AI provider errored. */
    failCategorization() {
      failCategorize = true;
    },
  };
}

function answer() {
  return [
    fauxText(
      `${ADVISOR_ANSWER}\n\n| Category | Amount |\n| --- | ---: |\n| Groceries | ₪215.30 |\n`,
    ),
  ];
}

function categorize(prompt: string) {
  return [...prompt.matchAll(/^ID:(\d+) \|.*$/gm)].flatMap(([line, id]) => {
    const category = knownMerchants.find(([pattern]) => pattern.test(line))?.[1];
    return category ? [{ id: Number(id), category, confidence: 0.95 }] : [];
  });
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return (content as { type: string; text?: string }[])
    .map((block) => (block.type === 'text' ? (block.text ?? '') : ''))
    .join('');
}

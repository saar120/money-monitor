import { MissingCategorizationCredentials } from './types.js';
import { completeSimple } from '@earendil-works/pi-ai/compat';
import { getBatchModelSpec, getConfiguredBatchThinkingLevel } from '../../config.js';
import { parseMeta } from '../../shared/types.js';
import { buildBatchCategorizerPrompt } from '../prompts.js';
import { hasEnvApiKey, resolveApiKey } from '../auth.js';
import { resolveModel } from '../ai-utils.js';
import type { CategorizationAdapter, CategorizationPrediction } from './types.js';

function formatTransaction(
  t: Parameters<CategorizationAdapter>[0]['transactions'][number],
): string {
  const meta = parseMeta(t.meta);
  const bankCat = meta.bankCategory ? ` | bank-category: ${meta.bankCategory}` : '';
  const memo = t.memo ? ` | memo: ${t.memo}` : '';
  const note = t.note ? ` | user-note: ${t.note}` : '';
  return `ID:${t.id} | ${t.date} | ₪${t.chargedAmount} | ${t.description}${memo}${note}${bankCat}`;
}

function cleanJsonResponse(text: string): string {
  return text
    .replace(/^```(?:json)?\n?/m, '')
    .replace(/\n?```$/m, '')
    .trim();
}

export const categorizeWithLlm: CategorizationAdapter = async ({ transactions, categories }) => {
  const validIds = new Set(transactions.map((transaction) => transaction.id));
  const validCategories = new Set(categories.map((category) => category.name));
  const { model, provider } = resolveModel(getBatchModelSpec());
  const reasoning = getConfiguredBatchThinkingLevel(model.reasoning);
  const apiKey = await resolveApiKey(provider);
  if (!apiKey && !hasEnvApiKey(provider)) throw new MissingCategorizationCredentials();
  const response = await completeSimple(
    model,
    {
      systemPrompt: buildBatchCategorizerPrompt(categories),
      messages: [
        {
          role: 'user',
          content: `Categorize these transactions:\n${transactions.map(formatTransaction).join('\n')}`,
          timestamp: Date.now(),
        },
      ],
    },
    { ...(apiKey ? { apiKey } : {}), ...(reasoning ? { reasoning } : {}) },
  );
  if (response.stopReason === 'error' || response.stopReason === 'aborted') {
    const message =
      'errorMessage' in response && response.errorMessage
        ? String(response.errorMessage)
        : 'Categorization request failed';
    console.error('[AI] Categorization request failed:', message);
    throw new Error(message);
  }
  const text = response.content
    .filter((block): block is { type: 'text'; text: string } => block.type === 'text')
    .map((block) => block.text)
    .join('');

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleanJsonResponse(text));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[AI] Failed to process categorization results:', message);
    throw new Error(`Categorizer returned invalid JSON: ${message}`, { cause: error });
  }
  if (!Array.isArray(parsed)) {
    throw new Error('Categorizer returned a non-array JSON response');
  }
  const predictions = (parsed as CategorizationPrediction[]).filter(
    ({ id, category }) => validIds.has(id) && validCategories.has(category),
  );
  if (parsed.length && !predictions.length)
    throw new Error('Categorizer returned only invalid predictions');
  return predictions;
};

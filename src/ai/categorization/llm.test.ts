const { completeSimpleMock } = vi.hoisted(() => ({ completeSimpleMock: vi.fn() }));

export {};

vi.mock('@earendil-works/pi-ai/compat', () => ({ completeSimple: completeSimpleMock }));
vi.mock('../ai-utils.js', () => ({
  resolveModel: () => ({ model: { reasoning: false }, provider: 'anthropic' }),
}));
vi.mock('../auth.js', () => ({
  hasEnvApiKey: () => false,
  resolveApiKey: vi.fn().mockResolvedValue('test-key'),
}));
vi.mock('../../config.js', () => ({
  getBatchModelSpec: () => 'anthropic:test',
  getConfiguredBatchThinkingLevel: () => undefined,
}));

const { resolveApiKey } = await import('../auth.js');
const { categorizeWithLlm } = await import('./llm.js');

describe('LLM categorization adapter', () => {
  it('preserves the existing completeSimple categorization flow', async () => {
    completeSimpleMock.mockResolvedValue({
      content: [
        {
          type: 'text',
          text: '```json\n[{"id":1,"category":"food","confidence":0.91}]\n```',
        },
      ],
    });
    const predictions = await categorizeWithLlm({
      transactions: [
        {
          id: 1,
          date: '2026-09-20',
          chargedAmount: -50,
          description: 'Cafe',
          memo: null,
          note: 'Team coffee',
          meta: null,
        } as never,
      ],
      categories: [{ name: 'food', label: 'Food', rules: 'Restaurants', ignoredFromStats: false }],
    });

    expect(predictions).toEqual([{ id: 1, category: 'food', confidence: 0.91 }]);
    expect(completeSimpleMock).toHaveBeenCalledOnce();
    expect(completeSimpleMock.mock.calls[0][1].messages[0].content).toContain('ID:1');
    expect(completeSimpleMock.mock.calls[0][1].messages[0].content).toContain(
      'user-note: Team coffee',
    );
  });

  it('throws the provider error when completeSimple returns stopReason error', async () => {
    completeSimpleMock.mockResolvedValue({
      stopReason: 'error',
      errorMessage: 'You have hit your ChatGPT usage limit.',
      content: [],
    });

    await expect(
      categorizeWithLlm({
        transactions: [
          {
            id: 1,
            date: '2026-09-20',
            chargedAmount: -50,
            description: 'Cafe',
            memo: null,
            meta: null,
          } as never,
        ],
        categories: [
          { name: 'food', label: 'Food', rules: 'Restaurants', ignoredFromStats: false },
        ],
      }),
    ).rejects.toThrow('You have hit your ChatGPT usage limit.');
  });

  it('throws when the model returns malformed JSON instead of silently succeeding', async () => {
    completeSimpleMock.mockResolvedValue({
      stopReason: 'stop',
      content: [{ type: 'text', text: 'not valid json' }],
    });

    await expect(
      categorizeWithLlm({
        transactions: [
          {
            id: 1,
            date: '2026-09-20',
            chargedAmount: -50,
            description: 'Cafe',
            memo: null,
            meta: null,
          } as never,
        ],
        categories: [
          { name: 'food', label: 'Food', rules: 'Restaurants', ignoredFromStats: false },
        ],
      }),
    ).rejects.toThrow('Categorizer returned invalid JSON');
  });
  it('rejects a response made entirely of invalid predictions', async () => {
    completeSimpleMock.mockResolvedValue({
      content: [{ type: 'text', text: '[{"id":1,"category":"invented"}]' }],
    });
    await expect(
      categorizeWithLlm({
        transactions: [{ id: 1, description: 'Example', meta: null } as never],
        categories: [],
      }),
    ).rejects.toThrow('only invalid predictions');
  });

  it('does not send anything without credentials', async () => {
    vi.mocked(resolveApiKey).mockResolvedValueOnce(undefined);
    completeSimpleMock.mockClear();
    await expect(categorizeWithLlm({ transactions: [], categories: [] })).rejects.toBeInstanceOf(
      (await import('./types.js')).MissingCategorizationCredentials,
    );
    expect(completeSimpleMock).not.toHaveBeenCalled();
  });
});

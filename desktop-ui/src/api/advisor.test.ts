import { describe, expect, it, vi } from 'vitest';

vi.mock('@/platform/bridge', () => ({ bridge: null }));

import { parseAdvisorEvent } from './advisor';

describe('parseAdvisorEvent', () => {
  it('parses every typed advisor SSE frame', () => {
    expect(
      parseAdvisorEvent({
        event: 'accepted',
        data: JSON.stringify({ replyId: 'r-1', state: 'generating' }),
      }),
    ).toEqual({ type: 'accepted', replyId: 'r-1', state: 'generating' });

    expect(
      parseAdvisorEvent({ event: 'text_delta', data: JSON.stringify({ text: 'Hello' }) }),
    ).toEqual({ type: 'text_delta', text: 'Hello' });

    expect(
      parseAdvisorEvent({
        event: 'status',
        data: JSON.stringify({ text: 'Checking spending...' }),
      }),
    ).toEqual({ type: 'status', text: 'Checking spending...' });

    const chart = {
      kind: 'bar',
      title: 'Monthly',
      currencyCode: 'ILS',
      points: [{ label: 'Jan', value: 100 }],
    };
    expect(parseAdvisorEvent({ event: 'chart', data: JSON.stringify({ chart }) })).toEqual({
      type: 'chart',
      chart,
    });

    expect(
      parseAdvisorEvent({
        event: 'result',
        data: JSON.stringify({ replyId: 'r-1', text: 'Done' }),
      }),
    ).toEqual({ type: 'result', replyId: 'r-1', text: 'Done' });

    expect(
      parseAdvisorEvent({
        event: 'error',
        data: JSON.stringify({ replyId: 'r-1', text: 'Failed' }),
      }),
    ).toEqual({ type: 'error', replyId: 'r-1', text: 'Failed' });
  });

  it('ignores malformed or unknown frames', () => {
    expect(parseAdvisorEvent({ event: 'text_delta', data: 'not-json' })).toBeNull();
    expect(parseAdvisorEvent({ event: 'accepted', data: '{}' })).toBeNull();
    expect(parseAdvisorEvent({ event: 'unknown', data: '{"text":"hi"}' })).toBeNull();
    expect(
      parseAdvisorEvent({
        event: 'accepted',
        data: JSON.stringify({ replyId: 'r-2', state: 'bogus' }),
      }),
    ).toEqual({ type: 'accepted', replyId: 'r-2' });
  });
});

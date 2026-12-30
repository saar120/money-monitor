import { describe, expect, it, vi } from 'vitest';
import { createEditQueue, type EditCommand } from './edit-queue';
import { ApiError } from './errors';

interface Item {
  id: number;
  resourceVersion: number;
  category: string;
  note: string;
}
type Patch = Partial<Pick<Item, 'category' | 'note'>>;

const item: Item = { id: 7, resourceVersion: 1, category: 'food', note: '' };

/** A queue whose server answers only when the test says so. */
function setup() {
  const requests: {
    command: EditCommand<Patch>;
    answer: PromiseWithResolvers<Item>;
  }[] = [];
  const saved: Item[] = [];
  const queue = createEditQueue<Item, Patch>({
    submit(_id, command) {
      const answer = Promise.withResolvers<Item>();
      requests.push({ command, answer });
      return answer.promise;
    },
    onSaved: (next) => saved.push(next),
  });
  return { queue, requests, saved, edit: () => queue.getEdits().get(item.id) };
}

describe('edit queue', () => {
  it('sends one command at a time and merges the edits made meanwhile', async () => {
    const { queue, requests, saved, edit } = setup();
    queue.edit(item, { category: 'travel' });
    queue.edit(item, { category: 'fuel' });
    queue.edit(item, { note: 'trip' });
    expect(requests).toHaveLength(1);
    expect(edit()?.patch).toEqual({ category: 'fuel', note: 'trip' });

    requests[0]!.answer.resolve({ ...item, resourceVersion: 2, category: 'travel' });
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]!.command).toMatchObject({
      expectedVersion: 2,
      patch: { category: 'fuel', note: 'trip' },
    });

    requests[1]!.answer.resolve({ ...item, resourceVersion: 3, category: 'fuel', note: 'trip' });
    await vi.waitFor(() => expect(edit()).toBeUndefined());
    expect(saved.map((next) => next.resourceVersion)).toEqual([2, 3]);
  });

  it('repeats the identical command when the reply was lost', async () => {
    const { queue, requests, edit } = setup();
    queue.edit(item, { category: 'travel' });
    requests[0]!.answer.reject(new TypeError('Failed to fetch'));
    await vi.waitFor(() => expect(edit()?.failure).toEqual({ reason: 'unknown' }));

    queue.edit(item, { note: 'later' });
    expect(requests).toHaveLength(1);
    queue.retry(item.id);
    expect(requests[1]!.command).toEqual(requests[0]!.command);
  });

  it('keeps the edit after a conflict and applies it to the newer version on retry', async () => {
    const { queue, requests, edit } = setup();
    queue.edit(item, { category: 'travel' });
    const current = { ...item, resourceVersion: 5, note: 'from the phone' };
    requests[0]!.answer.reject(
      new ApiError(409, { error: 'mutation_conflict', code: 'mutation_conflict', current }),
    );
    await vi.waitFor(() => {
      expect(edit()).toEqual({
        item: current,
        patch: { category: 'travel' },
        failure: { reason: 'conflict' },
      });
    });

    queue.retry(item.id);
    expect(requests[1]!.command).toMatchObject({
      expectedVersion: 5,
      patch: { category: 'travel' },
    });
    expect(requests[1]!.command.commandId).not.toBe(requests[0]!.command.commandId);
  });

  it('sends a corrected edit immediately after a rejection', async () => {
    const { queue, requests, edit } = setup();
    queue.edit(item, { category: 'deleted-category' });
    requests[0]!.answer.reject(new ApiError(400, { error: 'Invalid category' }));
    await vi.waitFor(() => expect(edit()?.failure).toEqual({ reason: 'rejected' }));

    queue.edit(item, { category: 'groceries' });
    expect(requests).toHaveLength(2);
    expect(requests[1]!.command).toMatchObject({
      expectedVersion: 1,
      patch: { category: 'groceries' },
    });
    expect(requests[1]!.command.commandId).not.toBe(requests[0]!.command.commandId);
    expect(edit()?.failure).toBeNull();
  });

  it('discards a failed or in-flight edit and ignores stale replies', async () => {
    const { queue, requests, saved, edit } = setup();
    queue.edit(item, { category: 'deleted-category' });
    requests[0]!.answer.reject(new ApiError(400, { error: 'Invalid category' }));
    await vi.waitFor(() => expect(edit()?.failure).toEqual({ reason: 'rejected' }));

    queue.discard(item.id);
    expect(edit()).toBeUndefined();
    queue.retry(item.id);
    expect(requests).toHaveLength(1);

    // Discarding while in flight ignores the late reply.
    queue.edit(item, { note: 'cancelled' });
    expect(requests).toHaveLength(2);
    queue.discard(item.id);
    requests[1]!.answer.resolve({ ...item, resourceVersion: 2, note: 'cancelled' });
    await Promise.resolve();
    expect(edit()).toBeUndefined();
    expect(saved).toHaveLength(0);
  });

  it('clears the queue and ignores replies or retries from before the clear', async () => {
    const { queue, requests, saved, edit } = setup();
    queue.edit(item, { category: 'travel' });
    queue.clear();
    expect(queue.getEdits().size).toBe(0);

    requests[0]!.answer.resolve({ ...item, resourceVersion: 2, category: 'travel' });
    await Promise.resolve();
    expect(saved).toHaveLength(0);
    expect(edit()).toBeUndefined();

    queue.edit(item, { category: 'dining' });
    queue.clear();
    requests[1]!.answer.reject(new TypeError('Failed to fetch'));
    await Promise.resolve();
    expect(edit()).toBeUndefined();

    queue.retry(item.id);
    expect(requests).toHaveLength(2);
  });

  it('waits for in-flight saves to settle on flush', async () => {
    const { queue, requests } = setup();
    queue.edit(item, { category: 'travel' });
    queue.edit(item, { note: 'trip' });

    let flushed = false;
    const flushing = queue.flush().then(() => {
      flushed = true;
    });
    await Promise.resolve();
    expect(flushed).toBe(false);

    requests[0]!.answer.resolve({ ...item, resourceVersion: 2, category: 'travel' });
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(flushed).toBe(false);

    requests[1]!.answer.resolve({ ...item, resourceVersion: 3, category: 'travel', note: 'trip' });
    await flushing;
    expect(flushed).toBe(true);
  });
});

import { createSseParser, type SseFrame } from '@shared/sse-parser';

/**
 * Reads a server-sent event stream with `for await`. Ends when the server closes it; leaving
 * the loop closes the connection.
 */
export async function* readEvents(response: Response): AsyncGenerator<SseFrame> {
  if (!response.body) throw new Error('The response has no body');
  const frames: SseFrame[] = [];
  const parser = createSseParser((frame) => frames.push(frame));
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    parser.push(chunk);
    yield* frames.splice(0);
  }
  parser.finish();
  yield* frames;
}

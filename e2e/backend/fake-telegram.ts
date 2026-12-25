import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type https from 'node:https';
import type { AddressInfo } from 'node:net';
import { telegram } from './world.ts';

/**
 * Answers the Telegram bot API on this machine. The owner in `world.ts` has just written to the
 * bot, and every message the bot sends is printed, so specs find it in `backend.log()`.
 */
export function startFakeTelegram() {
  let greeted = false;
  const server = http.createServer((request, response) => void answer(request, response));
  server.listen(0, '127.0.0.1');
  server.unref();

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const [, token, method] = request.url!.match(/^\/bot([^/]+)\/(\w+)/)!;
    const body = await readJson(request);
    const reply = (status: number, content: object) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(content));
    };
    if (token !== telegram.token)
      return reply(401, { ok: false, error_code: 401, description: 'Unauthorized' });
    if (method === 'getMe')
      return reply(200, {
        ok: true,
        result: { id: 1, is_bot: true, first_name: 'E2E', username: 'e2e_bot' },
      });
    if (method === 'getUpdates') {
      // Only the polling loop sends a timeout. Without news it waits until the bot hangs up.
      if (body.timeout && greeted) return;
      const updates = body.timeout ? [greeting()] : [];
      if (updates.length) greeted = true;
      return reply(200, { ok: true, result: updates });
    }
    if (method === 'sendMessage')
      console.log(`[Fake Telegram] to ${String(body.chat_id)}: ${String(body.text)}`);
    reply(200, { ok: true, result: true });
  }

  return {
    /** Stands in for `https.request` to the bot API. */
    request: (options: https.RequestOptions) =>
      http.request({
        method: options.method,
        path: options.path,
        headers: options.headers,
        host: '127.0.0.1',
        port: (server.address() as AddressInfo).port,
      }),
  };
}

function greeting() {
  const person = { id: telegram.userId, first_name: 'Owner' };
  return {
    update_id: 1,
    message: {
      message_id: 1,
      date: Math.floor(Date.now() / 1000),
      from: { ...person, is_bot: false },
      chat: { ...person, type: 'private' },
      text: 'Hello',
    },
  };
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of request.setEncoding('utf8')) text += chunk as string;
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

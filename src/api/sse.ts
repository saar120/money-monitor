import type { ServerResponse } from 'node:http';
import type { ScrapeEvent, ScrapeEventType, ScrapeStage } from '../shared/api/sync.js';

export type SseEventType = ScrapeEventType;
export type SseEvent = ScrapeEvent;
export type { ScrapeStage };

const clients = new Set<ServerResponse>();

export function addSseClient(res: ServerResponse): void {
  clients.add(res);
}

export function removeSseClient(res: ServerResponse): void {
  clients.delete(res);
}

export function broadcastSseEvent(event: SseEvent): void {
  const data = JSON.stringify(event);
  for (const client of clients) {
    try {
      if (client.destroyed) clients.delete(client);
      else client.write(`data: ${data}\n\n`);
    } catch {
      clients.delete(client);
    }
  }
}

export function closeSseClients() {
  for (const client of clients) client.end();
  clients.clear();
}

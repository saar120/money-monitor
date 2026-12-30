import type { ErrorBody } from '@shared/api/common';
import { bridge } from '@/platform/bridge';
import { ApiError } from './errors';

type QueryValue = string | number | boolean | undefined;

interface Options {
  query?: Readonly<Record<string, QueryValue>>;
  /** Sent as JSON, or as it is when it is a file. */
  body?: object;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

/** Talks to the local server. The caller names the response type from `@shared/api`. */
export const http = {
  get: <T>(path: string, options?: Omit<Options, 'body'>) => json<T>('GET', path, options),
  post: <T>(path: string, body?: object, options?: Options) =>
    json<T>('POST', path, { ...options, body }),
  put: <T>(path: string, body: object, options?: Options) =>
    json<T>('PUT', path, { ...options, body }),
  patch: <T>(path: string, body: object, options?: Options) =>
    json<T>('PATCH', path, { ...options, body }),
  delete: <T>(path: string, options?: Options) => json<T>('DELETE', path, options),
};

async function json<T>(method: string, path: string, options?: Options): Promise<T> {
  const response = await send(method, path, options);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** The raw response of a successful request, for streams. */
export async function send(method: string, path: string, options: Options = {}): Promise<Response> {
  const { query, body, headers, signal } = options;
  const isFile = body instanceof Blob;
  const token = bridge?.getAuthToken() ?? localStorage.getItem('money_monitor_api_token');
  const response = await fetch(`/api${path}${queryString(query)}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body && !isFile ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body ? { body: isFile ? body : JSON.stringify(body) } : {}),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new ApiError(response.status, await errorBody(response));
  return response;
}

async function errorBody(response: Response): Promise<ErrorBody> {
  try {
    return (await response.json()) as ErrorBody;
  } catch {
    return { error: response.statusText };
  }
}

function queryString(query: Options['query'] = {}) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query))
    if (value !== undefined && value !== '') params.set(name, String(value));
  return params.size ? `?${params}` : '';
}

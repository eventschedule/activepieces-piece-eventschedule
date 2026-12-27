import {
  httpClient,
  HttpMethod,
  HttpMessageBody,
  QueryParams,
} from '@activepieces/pieces-common';

export interface AuthProps {
  base_url: string;
  api_key: string;
}

export type Row = Record<string, unknown>;

interface Answer {
  data: unknown;
  meta?: { last_page?: number };
}

const PAGE_SIZE = 100;

export class EventScheduleError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'EventScheduleError';
  }
}

/** The address of the API, whether the install's own address was given with or without /api. */
export function apiUrl(baseUrl: string): string {
  const address = baseUrl.trim().replace(/\/+$/, '').replace(/\/api$/, '');
  if (!/^https?:\/\/[^\s?#@]+$/i.test(address)) {
    throw new Error('The Base URL has to be a full address, such as https://eventschedule.com');
  }
  return `${address}/api`;
}

/** What the API said went wrong: every message of a refused form, or its one sentence. */
export function failureText(body: unknown): string | null {
  if (body === null || typeof body !== 'object') return null;

  const errors: unknown = Reflect.get(body, 'errors');
  if (errors !== null && typeof errors === 'object') {
    const all = Object.values(errors).flat().filter(Boolean);
    if (all.length > 0) return all.join(' ');
  }
  const said = [Reflect.get(body, 'error'), Reflect.get(body, 'message')];
  return said.find((text): text is string => typeof text === 'string') ?? null;
}

const ADVICE: Record<number, string> = {
  401: 'Check the API key in the connection. A key lasts a year: get a new one in Event Schedule under Settings, Developers.',
  403: 'The account behind the API key may not do this, or the schedule is not on a Pro plan.',
  404: 'Check that the ID is right and belongs to the account behind the API key.',
  429: 'Event Schedule takes a limited number of requests a minute. Try again in a minute.',
};

function readable(error: unknown): Error {
  const response = error !== null && typeof error === 'object' ? Reflect.get(error, 'response') : null;
  if (response === null || typeof response !== 'object') {
    return error instanceof Error ? error : new Error('Event Schedule did not answer');
  }

  const status = Number(Reflect.get(response, 'status') ?? 0);
  const said = failureText(Reflect.get(response, 'body')) ?? `Event Schedule answered with status ${status}`;
  return new EventScheduleError([said, ADVICE[status]].filter(Boolean).join(' '), status);
}

let verifiedTls: Promise<unknown> | undefined;

/** Activepieces' client accepts any certificate, which is not enough for a request with a key. */
function verified(): Promise<unknown> {
  verifiedTls ??= import('undici').then(({ Agent }) => new Agent({ connect: { rejectUnauthorized: true } }));
  return verifiedTls;
}

export async function apiRequest(
  auth: AuthProps,
  method: HttpMethod,
  path: string,
  { query, body }: { query?: QueryParams; body?: HttpMessageBody } = {}
): Promise<Answer> {
  const url = apiUrl(auth.base_url) + path;
  let answer: unknown;
  try {
    const response = await httpClient.sendRequest(
      {
        method,
        url,
        queryParams: query,
        body,
        headers: { 'X-API-Key': auth.api_key.trim(), Accept: 'application/json' },
        // The key goes to the address in the connection and nowhere else.
        followRedirects: false,
      },
      { dispatcher: await verified() }
    );
    answer = response.body;
  } catch (error) {
    throw readable(error);
  }

  if (answer === null || typeof answer !== 'object' || !('data' in answer)) {
    throw new Error(
      'The Base URL did not answer as Event Schedule does. It is https://eventschedule.com, or the address of your own install.'
    );
  }
  return answer as Answer;
}

export async function apiRow(...request: Parameters<typeof apiRequest>): Promise<Row> {
  return (await apiRequest(...request)).data as Row;
}

/** The rows of a list, page after page, up to a limit when one is given. */
export async function apiRows(
  auth: AuthProps,
  path: string,
  query: QueryParams = {},
  limit = Infinity
): Promise<Row[]> {
  const rows: Row[] = [];
  // The page size never changes between two pages: page 2 of another size starts somewhere else.
  const perPage = Math.min(PAGE_SIZE, limit);

  for (let page = 1; ; page++) {
    const answer = await apiRequest(auth, HttpMethod.GET, path, {
      query: { ...query, page: String(page), per_page: String(perPage) },
    });
    rows.push(...(answer.data as Row[]));

    if (rows.length >= limit || page >= Number(answer.meta?.last_page ?? 1)) {
      return rows.slice(0, limit === Infinity ? undefined : limit);
    }
  }
}

/** The value of an ID field, ready for an address. */
export function inPath(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) throw new Error('The ID is empty');
  return encodeURIComponent(text);
}

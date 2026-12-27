import { createHmac } from 'node:crypto';
import { httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventschedule } from '../src';
import { apiUrl, failureText } from '../src/lib/common/client';
import { hasZone, toDay, toUtc } from '../src/lib/common/dates';
import { isSigned } from '../src/lib/common/webhook';

const auth = { props: { base_url: 'https://events.example.com/', api_key: ' key ' } };

function answer(...bodies: unknown[]) {
  const spy = vi.spyOn(httpClient, 'sendRequest');
  for (const body of bodies) spy.mockResolvedValueOnce({ status: 200, headers: {}, body });
  return spy;
}

const run = (name: string, propsValue: Record<string, unknown>) =>
  Reflect.apply(eventschedule.actions()[name].run, undefined, [{ auth, propsValue }]);

afterEach(() => vi.restoreAllMocks());

describe('dates', () => {
  it('reads a time with no zone on the clock of the zone given with it', () => {
    expect(toUtc('2027-01-14T19:30:00', 'America/New_York')).toBe('2027-01-15 00:30:00');
    expect(toUtc('2027-07-14 19:30', 'America/New_York')).toBe('2027-07-14 23:30:00');
    // The clocks go forward at 02:00 on March 14 and back at 02:00 on November 7.
    expect(toUtc('2027-03-14T01:30', 'America/New_York')).toBe('2027-03-14 06:30:00');
    expect(toUtc('2027-03-14T03:30', 'America/New_York')).toBe('2027-03-14 07:30:00');
    expect(toUtc('2027-11-07T03:30', 'America/New_York')).toBe('2027-11-07 08:30:00');
  });

  it('keeps a zone that is written, and refuses what is not a date', () => {
    expect(toUtc('2027-07-14T19:30:00-04:00', 'Asia/Tokyo')).toBe('2027-07-14 23:30:00');
    expect(hasZone('2027-07-14 19:30:00Z')).toBe(true);
    expect(hasZone('2027-07-14 19:30')).toBe(false);
    for (const bad of ['', null, undefined, 'tomorrow', '2027-02-31', '2027-02-31T10:00']) {
      expect(toUtc(bad, 'UTC')).toBeNull();
    }
    expect(toDay('2027-07-14T23:30:00-04:00')).toBe('2027-07-14');
    expect(toDay('soon')).toBeNull();
  });
});

describe('the client', () => {
  it('finds the API from the address of the install', () => {
    expect(apiUrl(' https://eventschedule.com/ ')).toBe('https://eventschedule.com/api');
    expect(apiUrl('http://localhost:8000/api')).toBe('http://localhost:8000/api');
    for (const bad of ['eventschedule.com', 'ftp://x.example', 'https://a@b.example', 'https://x.example/?a=1', '']) {
      expect(() => apiUrl(bad)).toThrow(/full address/);
    }
  });

  it('says every message of a refused form', () => {
    expect(failureText({ error: 'Invalid', errors: { name: ['Name is needed.'], starts_at: ['Wrong date.'] } })).toBe(
      'Name is needed. Wrong date.'
    );
    expect(failureText({ error: 'Not found' })).toBe('Not found');
    expect(failureText('<html>')).toBeNull();
  });

  it('follows no redirect with the key, and says so when the address is not ours', async () => {
    const spy = answer('<html>');
    await expect(run('get_event', { event: 'a/b' })).rejects.toThrow(/did not answer as Event Schedule/);
    expect(spy.mock.calls[0][0]).toMatchObject({
      url: 'https://events.example.com/api/events/a%2Fb',
      followRedirects: false,
      headers: { 'X-API-Key': 'key' },
    });
  });
});

describe('actions', () => {
  it('creates an event on the clock of its schedule', async () => {
    const spy = answer({ data: { timezone: 'America/New_York' } }, { data: { id: 'x' } });
    await run('create_event', {
      schedule: 'blue-note', name: 'Jazz', starts_at: '2027-07-16 19:30', status: 'draft', description: '',
      sub_schedule: 'late', tickets: [{ type: 'General', price: 20, quantity: 5 }],
    });
    expect(spy.mock.calls[1][0].body).toEqual({
      name: 'Jazz', schedule: 'late', is_draft: true, starts_at: '2027-07-16 23:30:00',
      tickets_enabled: true, tickets: [{ type: 'General', price: 20, quantity: 5 }],
    });
  });

  it('does not guess the zone of an update, and sends only what was filled in', async () => {
    await expect(run('update_event', { event: 'x', starts_at: '2027-07-16 19:30' })).rejects.toThrow(/Time Zone/);
    await expect(run('update_event', { event: 'x' })).rejects.toThrow(/at least one field/);
    await expect(run('update_event', { event: 'x', starts_at: '2027-07-16 19:30', time_zone: 'Mars' })).rejects.toThrow(
      /not a time zone/
    );
    const spy = answer({ data: {} });
    await run('update_event', { event: 'x', name: 'New', venue_id: undefined, rsvp_enabled: false });
    expect(spy.mock.calls[0][0].body).toEqual({ name: 'New', rsvp_enabled: false });
  });

  it('reads page after page up to the limit', async () => {
    const page = (n: number) => ({ data: Array.from({ length: 100 }, (_, i) => ({ id: `${n}-${i}` })), meta: { last_page: 5 } });
    const spy = answer(page(1), page(2));
    expect(await run('find_events', { limit: 150, starts_after: '2027-03-14T10:00', name: '' })).toHaveLength(150);
    expect(spy.mock.calls.map(([request]) => request.queryParams)).toEqual([
      { starts_after: '2027-03-14', page: '1', per_page: '100' },
      { starts_after: '2027-03-14', page: '2', per_page: '100' },
    ]);
  });

  it('asks for at least one ticket', async () => {
    await expect(run('create_sale', { event: 'x', name: 'N', email: 'n@example.com', tickets: { a: 0 } })).rejects.toThrow(
      /at least one ticket/
    );
  });
});

describe('triggers', () => {
  const body = JSON.stringify({ event: 'sale.paid', timestamp: 't', data: { name: 'Zoë' } });
  const sign = (text: string, secret = 'shh') => `sha256=${createHmac('sha256', secret).update(text).digest('hex')}`;
  const deliver = (raw: string, signature?: string, secret: string | null = 'shh') =>
    Reflect.apply(eventschedule.triggers()['sale_paid'].run, undefined, [{
      auth,
      payload: { body: JSON.parse(raw), rawBody: raw, headers: signature ? { 'X-Webhook-Signature': signature } : {} },
      store: { get: async () => (secret ? { id: 'w', secret } : null) },
    }]);

  it('runs on what Event Schedule signed and on nothing else', async () => {
    expect(await deliver(body, sign(body))).toEqual([JSON.parse(body)]);
    expect(await deliver(body, sign(body, 'other'))).toEqual([]);
    expect(await deliver(body)).toEqual([]);
    expect(await deliver(body, sign(body), null)).toEqual([]);
    const ping = JSON.stringify({ event: 'webhook.test' });
    expect(await deliver(ping, sign(ping))).toEqual([]);
    expect(isSigned(undefined, sign(body), 'shh')).toBe(false);
  });

  it('has a trigger with a sample for every type, each its own', () => {
    const all = Object.values(eventschedule.triggers());
    expect(all).toHaveLength(17);
    for (const trigger of all) {
      const sample = trigger.sampleData as { event: string; data: object };
      expect(sample.event.replace('.', '_')).toBe(trigger.name);
      expect(Object.keys(sample.data).length).toBeGreaterThan(3);
    }
  });
});

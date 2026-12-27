// Installs the packed piece in a real Activepieces and drives it against a real Event Schedule.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { APP_DIR, API_KEY, APP_URL, APP_URL_FROM_AP, AP_URL, PIECE_DIR, PIECE_TGZ } = process.env;
const { name: PIECE, version } = JSON.parse(readFileSync(`${PIECE_DIR}/package.json`, 'utf8'));
let token = '';

async function call(base, headers, method, path, body) {
  const form = body instanceof FormData;
  const answer = await fetch(base + path, {
    method,
    headers: { accept: 'application/json', ...headers, ...(form || !body ? {} : { 'content-type': 'application/json' }) },
    body: form ? body : body && JSON.stringify(body),
  });
  const text = await answer.text();
  assert.ok(answer.ok, `${method} ${path}: ${answer.status} ${text.slice(0, 1500)}`);
  return text ? JSON.parse(text) : null;
}
const ap = (method, path, body) => call(`${AP_URL}/api/v1`, token ? { authorization: `Bearer ${token}` } : {}, method, path, body);
const api = async (method, path, body) => (await call(`${APP_URL}/api`, { 'x-api-key': API_KEY }, method, path, body)).data;
const step = async (name, run) => {
  const result = await run();
  console.log(`ok - ${name}`);
  return result;
};
async function until(what, check, seconds = 90) {
  for (let i = 0; i < seconds * 2; i++) {
    const found = await check().catch(() => null);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.fail(`Waited ${seconds} seconds for ${what}`);
}

const schedule = await api('POST', '/schedules', { name: 'Blue Note', type: 'talent', email: 'owner@example.com', timezone: 'America/New_York' });
const venue = await api('POST', '/schedules', { name: 'The Cellar', type: 'venue', email: 'owner@example.com', address1: '1 Main St', timezone: 'America/New_York' });
await api('POST', `/schedules/${schedule.subdomain}/groups`, { name: 'Late Shows' });
const year = new Date().getUTCFullYear() + 1;

// Every action, from the packed bundle itself.
const { eventschedule } = createRequire(import.meta.url)(`${PIECE_DIR}/${JSON.parse(readFileSync(`${PIECE_DIR}/package.json`)).main}`);
const auth = { props: { base_url: `${APP_URL}/`, api_key: API_KEY } };
const act = (name, propsValue) => eventschedule.actions()[name].run({ auth, propsValue });

await step('the connection tells a good key from a bad one, and a wrong address', async () => {
  const validate = (props) => eventschedule.auth.validate({ auth: props });
  assert.deepEqual(await validate(auth.props), { valid: true });
  assert.match((await validate({ ...auth.props, api_key: 'wrong' })).error, /Invalid API key/);
  assert.match((await validate({ ...auth.props, base_url: 'nowhere' })).error, /full address/);
});

await step('an event is created, updated by its External ID, changed, cancelled and deleted', async () => {
  const row = { schedule: schedule.subdomain, external_id: 'row-7', name: 'From a sheet', starts_at: `${year}-01-16 19:30` };
  const first = await act('upsert_event', { ...row, status: 'draft', duration: 2.5, venue_id: venue.id });
  assert.equal(first.starts_at, `${year}-01-17 00:30:00`);
  assert.equal(first.is_draft, true);
  const second = await act('upsert_event', { ...row, name: 'Edited' });
  assert.equal(second.id, first.id);
  const changed = await act('update_event', { event: first.id, status: 'published', starts_at: `${year}-01-16 20:00`, time_zone: 'Europe/Paris' });
  assert.deepEqual([changed.name, changed.starts_at, changed.venue_name, changed.is_draft], ['Edited', `${year}-01-16 19:00:00`, 'The Cellar', false]);
  assert.equal((await act('find_events', { external_id: 'row-7', limit: 10 })).length, 1);
  assert.equal((await act('cancel_event', { event: first.id })).is_cancelled, true);
  assert.equal((await act('find_events', { is_cancelled: '0', limit: 10 })).length, 0);
  assert.deepEqual(await act('delete_event', { event: first.id }), { deleted: true });
  await assert.rejects(act('get_event', { event: first.id }), /not found/i);
});

await step('schedules are read', async () => {
  assert.equal((await act('find_schedules', { limit: 10 })).length, 2);
  assert.equal((await act('find_schedules', { type: 'venue', limit: 10 })).length, 1);
  assert.equal((await act('get_schedule', { schedule: venue.subdomain })).name, 'The Cellar');
});

// The same package inside Activepieces.
const session = await ap('POST', '/authentication/sign-up', {
  email: 'owner@example.com', password: 'Not-a-secret-1', firstName: 'Test', lastName: 'Owner', trackEvents: false, newsLetter: false,
});
token = session.token;
const { projectId } = session;

const installed = await step('Activepieces installs the package', async () => {
  const form = new FormData();
  form.set('packageType', 'ARCHIVE');
  form.set('scope', 'PLATFORM');
  form.set('pieceName', PIECE);
  form.set('pieceVersion', version);
  form.set('pieceArchive', new Blob([readFileSync(PIECE_TGZ)], { type: 'application/gzip' }), 'piece.tgz');
  const piece = await ap('POST', '/pieces', form);
  assert.equal(Object.keys(piece.actions).length, 14);
  assert.equal(Object.keys(piece.triggers).length, 17);
  return piece;
});

const externalId = 'eventschedule';
await step('a connection is made, and a wrong key is refused', async () => {
  const connect = (api_key) => ap('POST', '/app-connections', {
    externalId, displayName: 'Event Schedule', pieceName: PIECE, pieceVersion: installed.version, projectId,
    type: 'CUSTOM_AUTH', value: { type: 'CUSTOM_AUTH', props: { base_url: APP_URL_FROM_AP, api_key } },
  });
  await assert.rejects(connect('wrong'), /Invalid API key/);
  await connect(API_KEY);
});
const connection = `{{connections['${externalId}']}}`;

const options = (actionOrTriggerName, propertyName, input, searchValue) =>
  ap('POST', '/pieces/options', {
    projectId, pieceName: PIECE, pieceVersion: installed.version, actionOrTriggerName, propertyName, searchValue, input: { auth: connection, ...input },
  });

await step('the lists in the editor are filled from the account', async () => {
  const labels = async (...request) => (await options(...request)).options.options.map(({ label }) => label);
  assert.deepEqual(await labels('create_event', 'schedule', {}, 'Blue'), ['Blue Note']);
  assert.deepEqual(await labels('create_event', 'venue_id', {}), ['The Cellar']);
  assert.deepEqual(await labels('create_event', 'sub_schedule', { schedule: schedule.subdomain }), ['Late Shows']);
  assert.ok((await labels('create_event', 'category_id', { schedule: schedule.subdomain })).length > 5);
});

const webhookPiece = await until('the Webhook piece of Activepieces', () => ap('GET', `/pieces/${encodeURIComponent('@activepieces/piece-webhook')}?projectId=${projectId}`));
const node = (type, name, settings, nextAction) => ({
  name, type, valid: true, displayName: name, lastUpdatedDate: new Date().toISOString(),
  settings: { propertySettings: {}, ...settings }, ...(nextAction ? { nextAction } : {}),
});
const action = (name, actionName, input, next) =>
  node('PIECE', name, {
    pieceName: PIECE, pieceVersion: installed.version, actionName, input: { auth: connection, ...input },
    errorHandlingOptions: { continueOnFailure: { value: false }, retryOnFailure: { value: false } },
  }, next);

async function publish(displayName, trigger) {
  const flow = await ap('POST', '/flows', { displayName, projectId });
  await ap('POST', `/flows/${flow.id}`, {
    type: 'IMPORT_FLOW', request: { displayName, trigger, schemaVersion: flow.version.schemaVersion, notes: null },
  });
  await ap('POST', `/flows/${flow.id}`, { type: 'LOCK_AND_PUBLISH', request: {} });
  await until(`the flow "${displayName}" to be on`, async () => (await ap('GET', `/flows/${flow.id}`)).status === 'ENABLED');
  return flow.id;
}
const runs = async (flowId) => (await ap('GET', `/flow-runs?projectId=${projectId}&flowId=${flowId}&limit=5`)).data;
async function finished(flowId) {
  const { id } = await until('the run to finish', async () =>
    (await runs(flowId)).find(({ status }) => !['QUEUED', 'RUNNING', 'PAUSED'].includes(status)));
  const run = await ap('GET', `/flow-runs/${id}`);
  assert.equal(run.status, 'SUCCEEDED', JSON.stringify(Object.entries(run.steps ?? {}).map(([name, { status, errorMessage }]) => [name, status, errorMessage])).slice(0, 2000));
  return run.steps;
}

// Ticket types are asked for by ID, so the flow that sells starts from an event that exists.
const event = await act('create_event', {
  schedule: schedule.subdomain, name: 'Friday Night Jazz', starts_at: `${year}-07-16 19:30`, sub_schedule: 'late-shows',
  payment_method: 'cash', ticket_currency_code: 'USD', tickets: [{ type: 'General', price: 20, quantity: 50, description: '' }, { type: 'Front Row', price: 35.5, quantity: 10 }],
});
assert.equal(event.starts_at, `${year}-07-16 23:30:00`);
const ticketId = (wanted) => event.tickets.find(({ type }) => type === wanted).id;

const sale = await step('a flow sells tickets and reads the sale back', async () => {
  const fields = await options('create_sale', 'tickets', { event: event.id });
  assert.deepEqual(Object.values(fields.options).map(({ displayName }) => displayName).sort(), ['Front Row', 'General']);

  const flowId = await publish('Sell', node('PIECE_TRIGGER', 'trigger', {
    pieceName: '@activepieces/piece-webhook', pieceVersion: webhookPiece.version, triggerName: 'catch_webhook', input: { authType: 'none' },
  }, action('step_1', 'create_sale', {
    event: event.id, name: '{{trigger.output.body.name}}', email: '{{trigger.output.body.email}}', tickets: { [ticketId('General')]: 2, [ticketId('Front Row')]: 1 },
  }, action('step_2', 'mark_sale_paid', { sale_id: '{{step_1.output.id}}' },
    action('step_3', 'find_sales', { email: '{{trigger.output.body.email}}', status: 'paid', limit: 5 })))));
  await call(AP_URL, {}, 'POST', `/api/v1/webhooks/${flowId}`, { name: 'Nathan Smith', email: 'nathan@example.com' });
  const steps = await finished(flowId);
  const [found] = steps.step_3.output;
  assert.deepEqual([found.name, found.status, Number(found.payment_amount), found.total_quantity], ['Nathan Smith', 'paid', 75.5, 3]);
  return found;
});

await step('a trigger adds its webhook, runs on a signed delivery only, and cleans up', async () => {
  const flowId = await publish('Tell the door', node('PIECE_TRIGGER', 'trigger', {
    pieceName: PIECE, pieceVersion: installed.version, triggerName: 'sale_paid', input: { auth: connection },
  }, action('step_1', 'get_sale', { sale_id: '{{trigger.output.data.id}}' })));
  const [webhook] = await api('GET', '/webhooks');
  assert.deepEqual(webhook.event_types, ['sale.paid']);

  const real = JSON.parse(execFileSync('php', [new URL('app.php', import.meta.url).pathname, 'deliver', sale.id], { cwd: APP_DIR, encoding: 'utf8' }));
  assert.equal(real.url, webhook.url);
  const send = (body, signature) => fetch(`${AP_URL}/api/v1/webhooks/${flowId}`, {
    method: 'POST', body, headers: { 'content-type': 'application/json', 'x-webhook-signature': signature },
  });
  const signature = real.headers['X-Webhook-Signature'];
  await send(real.body.replace('nathan@', 'mallory@'), signature);
  await send(real.body, signature);
  const steps = await finished(flowId);
  assert.equal(steps.step_1.output.id, sale.id);
  // The changed one was sent first, so it has had its chance.
  assert.equal((await runs(flowId)).length, 1);

  await ap('POST', `/flows/${flowId}`, { type: 'CHANGE_STATUS', request: { status: 'DISABLED' } });
  await until('the webhook to go', async () => (await api('GET', '/webhooks')).length === 0);
});
console.log('All steps passed');

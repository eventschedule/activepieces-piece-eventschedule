import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { eventscheduleAuth } from '../common/auth';
import { apiRequest, AuthProps, EventScheduleError, inPath, Row } from '../common/client';
import { isSigned } from '../common/webhook';
import { sampleOf, SAMPLES } from './samples';

const STORE_KEY = 'webhook';

interface Stored {
  id: string;
  secret: string;
}

/** Take a webhook away. One that is gone already is what was asked for. */
async function remove(auth: AuthProps, id: unknown): Promise<void> {
  try {
    await apiRequest(auth, HttpMethod.DELETE, `/webhooks/${inPath(id)}`);
  } catch (error) {
    if (!(error instanceof EventScheduleError) || error.status !== 404) throw error;
  }
}

async function subscribe(auth: AuthProps, url: string, type: string): Promise<Stored> {
  try {
    // This address is this flow's alone, so what is still there was left by a start that was cut
    // short, and would send everything twice.
    const { data: listed } = await apiRequest(auth, HttpMethod.GET, '/webhooks');
    for (const webhook of listed as Row[]) {
      if (webhook['url'] === url) await remove(auth, webhook['id']);
    }

    const { data } = await apiRequest(auth, HttpMethod.POST, '/webhooks', {
      body: { url, event_types: [type], description: `Activepieces: ${type}` },
    });
    return { id: String((data as Row)['id']), secret: String((data as Row)['secret']) };
  } catch (error) {
    if (error instanceof EventScheduleError && error.status === 404) {
      throw new Error('Triggers need Event Schedule 1.0.160 or later. Check the version of your install.');
    }
    if (error instanceof EventScheduleError && error.status === 422) {
      throw new Error(
        `${error.message} Event Schedule sends to public addresses only: if Activepieces runs on your own network, set AP_FRONTEND_URL to a public address.`
      );
    }
    throw error;
  }
}

function webhookTrigger(type: string, displayName: string, description: string, sample: Record<string, unknown>) {
  return createTrigger({
    auth: eventscheduleAuth,
    name: type.replace('.', '_'),
    classification: 'READ',
    displayName,
    description,
    aiMetadata: { description: `${description} The details are under "data".` },
    props: {},
    sampleData: sampleOf(type, sample),
    type: TriggerStrategy.WEBHOOK,
    async onEnable({ auth, webhookUrl, store }) {
      await store.put<Stored>(STORE_KEY, await subscribe(auth.props, webhookUrl, type));
    },
    async onDisable({ auth, store }) {
      const stored = await store.get<Stored>(STORE_KEY);
      if (stored) await remove(auth.props, stored.id);
      await store.delete(STORE_KEY);
    },
    async run({ payload, store }) {
      const stored = await store.get<Stored>(STORE_KEY);
      const signature = Object.entries(payload.headers ?? {}).find(
        ([name]) => name.toLowerCase() === 'x-webhook-signature'
      )?.[1];
      if (!isSigned(payload.rawBody, signature, stored?.secret)) return [];

      // The Test button in Event Schedule sends webhook.test, which asks for an answer, not a run.
      const body = payload.body as Row;
      return body['event'] === type ? [body] : [];
    },
  });
}

export const triggers = [
  webhookTrigger('sale.paid', 'Sale Paid', 'A sale was paid, or was free.', SAMPLES.sale),
  webhookTrigger('sale.created', 'Sale Created', 'An order or a sign-up came in, paid or not.', SAMPLES.newSale),
  webhookTrigger('sale.cancelled', 'Sale Cancelled', 'A sale was cancelled.', SAMPLES.cancelledSale),
  webhookTrigger('sale.refunded', 'Sale Refunded', 'A sale was refunded in full.', SAMPLES.refundedSale),
  webhookTrigger('ticket.scanned', 'Attendee Checked In', 'A ticket was scanned at the door.', SAMPLES.sale),
  webhookTrigger('ticket.booked', 'Pass Booking Created', 'A pass holder reserved a place.', SAMPLES.booking),
  webhookTrigger('ticket.booking_cancelled', 'Pass Booking Cancelled', 'A pass holder gave up a place.', SAMPLES.booking),
  webhookTrigger('installment.paid', 'Installment Paid', 'A payment of an installment plan was collected.', SAMPLES.installmentPaid),
  webhookTrigger('installment.failed', 'Installment Failed', 'A payment of an installment plan could not be collected.', SAMPLES.installmentFailed),
  webhookTrigger('event.created', 'Event Published', 'An event was added, or a draft was published.', SAMPLES.event),
  webhookTrigger('event.updated', 'Event Updated', 'A published event was saved.', SAMPLES.event),
  webhookTrigger('event.cancelled', 'Event Cancelled', 'An event was called off.', SAMPLES.cancelledEvent),
  webhookTrigger('event.deleted', 'Event Deleted', 'A published event was deleted.', SAMPLES.event),
  webhookTrigger('event.requested', 'Event Requested', 'Somebody asked for an event to be listed on your schedule.', SAMPLES.request),
  webhookTrigger('feedback.submitted', 'Feedback Submitted', 'An attendee rated an event.', SAMPLES.feedback),
  webhookTrigger('follower.created', 'New Follower', 'Somebody followed your schedule.', SAMPLES.follower),
  webhookTrigger('subscriber.confirmed', 'New Subscriber', 'Somebody joined the email list of your schedule.', SAMPLES.subscriber),
];

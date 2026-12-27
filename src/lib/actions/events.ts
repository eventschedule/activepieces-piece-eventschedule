import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { eventscheduleAuth } from '../common/auth';
import { apiRow, apiRows, AuthProps, inPath, Row } from '../common/client';
import { hasZone, toDay, toUtc } from '../common/dates';
import {
  categoryProp,
  eventProp,
  limitProp,
  scheduleProp,
  subScheduleProp,
  timeZoneProp,
  venueProp,
} from '../common/props';

const NAME = { displayName: 'Name', description: 'The name of the event' };
const STARTS_AT = {
  displayName: 'Starts At',
  description: 'A date and time, such as 2027-03-14 19:30 or 2027-03-14T19:30:00-04:00',
  placeholder: '2027-03-14 19:30',
};
const EXTERNAL_ID = 'The ID your own system knows this event by. A schedule can have it on one event only.';

/** What can be set on an event whether it is new or not. */
const details = {
  description: Property.LongText({
    displayName: 'Description',
    description: 'The full text of the event page. Markdown works.',
    required: false,
  }),
  short_description: Property.ShortText({
    displayName: 'Short Description',
    description: 'One or two sentences for lists and link previews',
    required: false,
  }),
  duration: Property.Number({
    displayName: 'Duration (Hours)',
    description: 'How long the event is, in hours',
    required: false,
  }),
  status: Property.StaticDropdown({
    displayName: 'Status',
    description: "Who can see the event. A new event left without one follows the schedule's setting.",
    required: false,
    options: {
      options: [
        { label: 'Published', value: 'published' },
        { label: 'Draft', value: 'draft' },
      ],
    },
  }),
  venue_id: venueProp,
  category_id: categoryProp,
  flyer_image_url: Property.ShortText({
    displayName: 'Flyer Image URL',
    description: 'The public address of a picture, which Event Schedule copies as the flyer',
    required: false,
  }),
  event_url: Property.ShortText({
    displayName: 'Website',
    description: 'The address of an online event',
    required: false,
  }),
  registration_url: Property.ShortText({
    displayName: 'Registration URL',
    description: 'Where people get tickets, when they are sold somewhere else',
    required: false,
  }),
  rsvp_enabled: Property.StaticDropdown({
    displayName: 'Free Registration',
    description: 'Whether people can sign up for free, with a name and an email address',
    required: false,
    options: {
      options: [
        { label: 'On', value: true },
        { label: 'Off', value: false },
      ],
    },
  }),
  rsvp_limit: Property.Number({
    displayName: 'Registration Limit',
    description: 'The most people who can sign up for one date',
    required: false,
  }),
};

const newEvent = {
  schedule: scheduleProp(true, 'The schedule to add the event to'),
  name: Property.ShortText({ ...NAME, required: true }),
  starts_at: Property.ShortText({ ...STARTS_AT, required: true }),
  time_zone: timeZoneProp('Where the time above is, if it does not say. Left empty, the time zone of the schedule.'),
};

function isSet(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
}

function utc(value: unknown, timeZone: unknown): string {
  let moment: string | null;
  try {
    moment = toUtc(value, String(timeZone || 'UTC'));
  } catch {
    throw new Error(`"${timeZone}" is not a time zone. Use a name such as America/New_York`);
  }
  if (moment === null) {
    throw new Error(`"${value}" is not a date and time. Use a value such as 2027-03-14 19:30`);
  }
  return moment;
}

/** The fields somebody filled in, named as the API names them. */
function eventBody(fields: Row): Row {
  const { status, tickets, ...rest } = fields;
  const body = Object.fromEntries(Object.entries(rest).filter(([, value]) => isSet(value)));
  if (isSet(status)) body['is_draft'] = status === 'draft';
  if (Array.isArray(tickets) && tickets.length > 0) {
    body['tickets_enabled'] = true;
    body['tickets'] = tickets;
  }
  return body;
}

async function saveNewEvent(auth: AuthProps, props: Row, upsert: boolean): Promise<Row> {
  const { schedule, sub_schedule, starts_at, time_zone, ...fields } = props;
  const path = inPath(schedule);
  const zone =
    isSet(time_zone) || hasZone(starts_at)
      ? time_zone
      : (await apiRow(auth, HttpMethod.GET, `/schedules/${path}`))['timezone'];

  return await apiRow(auth, HttpMethod.POST, `/events/${path}`, {
    body: {
      ...eventBody({ ...fields, schedule: sub_schedule }),
      starts_at: utc(starts_at, zone),
      ...(upsert ? { upsert: true } : {}),
    },
  });
}

export const createEvent = createAction({
  auth: eventscheduleAuth,
  name: 'create_event',
  classification: 'WRITE',
  displayName: 'Create Event',
  description: 'Adds an event to a schedule, with tickets if you like.',
  aiMetadata: {
    description:
      'Creates an event on a schedule and returns it with its public URL. A time without an offset is read in the time zone of the schedule. Each call makes a new event, so to avoid doubles use Create or Update Event with an External ID.',
    idempotent: false,
  },
  props: {
    ...newEvent,
    ...details,
    sub_schedule: subScheduleProp,
    external_id: Property.ShortText({ displayName: 'External ID', description: EXTERNAL_ID, required: false }),
    tickets: Property.Array({
      displayName: 'Ticket Types',
      description: 'The ticket types to sell. Adding one turns ticket sales on.',
      required: false,
      properties: {
        type: Property.ShortText({ displayName: 'Name', description: 'Such as General Admission', required: true }),
        price: Property.Number({ displayName: 'Price', description: '0 for a free ticket', required: true, defaultValue: 0 }),
        quantity: Property.Number({ displayName: 'Quantity', description: '0 for no limit', required: true, defaultValue: 0 }),
        description: Property.ShortText({ displayName: 'Description', description: 'What the ticket includes', required: false }),
      },
    }),
    ticket_currency_code: Property.ShortText({
      displayName: 'Ticket Currency',
      description: 'The three-letter code of the currency the prices are in, such as USD',
      required: false,
    }),
    payment_method: Property.StaticDropdown({
      displayName: 'Payment Method',
      description: 'How tickets are paid for. It has to be set up in Event Schedule first.',
      required: false,
      options: {
        options: [
          { label: 'Stripe', value: 'stripe' },
          { label: 'PayPal', value: 'paypal' },
          { label: 'Cash', value: 'cash' },
          { label: 'Invoice Ninja', value: 'invoiceninja' },
          { label: 'Payment URL', value: 'payment_url' },
          { label: 'PayFast', value: 'payfast' },
          { label: 'Razorpay', value: 'razorpay' },
          { label: 'Manual', value: 'manual' },
        ],
      },
    }),
  },
  run: async ({ auth, propsValue }) => await saveNewEvent(auth.props, propsValue, false),
});

export const upsertEvent = createAction({
  auth: eventscheduleAuth,
  name: 'upsert_event',
  classification: 'WRITE',
  displayName: 'Create or Update Event',
  description: 'Updates the event that has your External ID, or adds it if there is none.',
  aiMetadata: {
    description:
      'Keeps an event in step with a record somewhere else: the event with this External ID on the schedule is updated, or created when there is none. Safe to repeat. Ticket types are left alone.',
    idempotent: true,
  },
  props: {
    schedule: newEvent.schedule,
    external_id: Property.ShortText({ displayName: 'External ID', description: EXTERNAL_ID, required: true }),
    name: newEvent.name,
    starts_at: newEvent.starts_at,
    time_zone: newEvent.time_zone,
    // No tickets here: a list sent for an event that exists replaces the types it already sells.
    ...details,
    sub_schedule: subScheduleProp,
  },
  run: async ({ auth, propsValue }) => await saveNewEvent(auth.props, propsValue, true),
});

export const updateEvent = createAction({
  auth: eventscheduleAuth,
  name: 'update_event',
  classification: 'WRITE',
  displayName: 'Update Event',
  description: 'Changes the fields you fill in and keeps the rest.',
  aiMetadata: {
    description: 'Changes only the given fields of an event. Find its ID with Find Events. Safe to repeat.',
    idempotent: true,
  },
  props: {
    event: eventProp,
    name: Property.ShortText({ ...NAME, required: false }),
    starts_at: Property.ShortText({ ...STARTS_AT, required: false }),
    time_zone: timeZoneProp('Where the time above is. Needed when it does not say.'),
    ...details,
    external_id: Property.ShortText({ displayName: 'External ID', description: EXTERNAL_ID, required: false }),
  },
  async run({ auth, propsValue }) {
    const { event, starts_at, time_zone, ...fields } = propsValue;
    const body = eventBody(fields);
    if (isSet(starts_at)) {
      if (!isSet(time_zone) && !hasZone(starts_at)) {
        throw new Error('Fill in the Time Zone, or give Starts At with its offset, such as 2027-03-14T19:30:00-04:00');
      }
      body['starts_at'] = utc(starts_at, time_zone);
    }
    if (Object.keys(body).length === 0) throw new Error('Fill in at least one field to change');

    return await apiRow(auth.props, HttpMethod.PUT, `/events/${inPath(event)}`, { body });
  },
});

export const getEvent = createAction({
  auth: eventscheduleAuth,
  name: 'get_event',
  classification: 'READ',
  displayName: 'Get Event',
  description: 'Gets one event with its tickets, venue and schedules.',
  aiMetadata: { description: 'Returns one event by its ID. Times are in UTC. Read-only.', idempotent: true },
  props: { event: eventProp },
  run: async ({ auth, propsValue }) =>
    await apiRow(auth.props, HttpMethod.GET, `/events/${inPath(propsValue.event)}`),
});

export const findEvents = createAction({
  auth: eventscheduleAuth,
  name: 'find_events',
  classification: 'SEARCH',
  displayName: 'Find Events',
  description: 'Lists events by name, date, schedule or External ID.',
  aiMetadata: {
    description: 'Lists events of the account, filtered by any mix of the fields. Times are in UTC. Read-only.',
    idempotent: true,
  },
  props: {
    schedule: scheduleProp(false, 'Only the events of this schedule'),
    name: Property.ShortText({ displayName: 'Name', description: 'Events with this text in their name', required: false }),
    external_id: Property.ShortText({ displayName: 'External ID', description: 'The event your own system knows by this ID', required: false }),
    starts_after: Property.ShortText({ displayName: 'Starts After', description: 'A date, such as 2027-03-14', required: false }),
    starts_before: Property.ShortText({ displayName: 'Starts Before', description: 'A date, such as 2027-03-14', required: false }),
    is_cancelled: Property.StaticDropdown({
      displayName: 'Cancelled',
      description: 'Only cancelled events, or only the ones that are not',
      required: false,
      options: {
        options: [
          { label: 'Only cancelled', value: '1' },
          { label: 'Not cancelled', value: '0' },
        ],
      },
    }),
    limit: limitProp,
  },
  async run({ auth, propsValue }) {
    const { schedule, limit, starts_after, starts_before, ...filters } = propsValue;
    const query = queryOf({ ...filters, subdomain: schedule, ...days({ starts_after, starts_before }) });
    return await apiRows(auth.props, '/events', query, Math.max(1, limit));
  },
});

/** Filters that take a day, which may have been given with a time. */
export function days(fields: Row): Row {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([, value]) => isSet(value))
      .map(([field, value]) => {
        const day = toDay(value);
        if (day === null) throw new Error(`"${value}" is not a date. Use a value such as 2027-03-14`);
        return [field, day];
      })
  );
}

export function queryOf(filters: Row): QueryParams {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => isSet(value)).map(([field, value]) => [field, String(value)])
  );
}

export const cancelEvent = createAction({
  auth: eventscheduleAuth,
  name: 'cancel_event',
  classification: 'DESTRUCTIVE',
  displayName: 'Cancel Event',
  description: 'Calls an event off but keeps its page and its sales.',
  aiMetadata: {
    description:
      'Marks an event as cancelled. Its page and sales stay. When Notify Attendees is on, everybody with a ticket is emailed, so ask first.',
    idempotent: true,
  },
  props: {
    event: eventProp,
    notify_attendees: Property.Checkbox({
      displayName: 'Notify Attendees',
      description: 'Email the people who bought a ticket or signed up',
      required: false,
      defaultValue: false,
    }),
    message: Property.LongText({ displayName: 'Message', description: 'A note for the email, up to 280 characters', required: false }),
  },
  async run({ auth, propsValue }) {
    const { event, notify_attendees, message } = propsValue;
    return await apiRow(auth.props, HttpMethod.POST, `/events/${inPath(event)}/cancel`, {
      body: { notify_attendees: notify_attendees === true, ...(message ? { message } : {}) },
    });
  },
});

export const deleteEvent = createAction({
  auth: eventscheduleAuth,
  name: 'delete_event',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Event',
  description: 'Deletes an event that has no sales.',
  aiMetadata: {
    description: 'Deletes an event for good. One with sales is refused: cancel it instead with Cancel Event.',
    idempotent: false,
  },
  props: { event: eventProp },
  async run({ auth, propsValue }) {
    await apiRow(auth.props, HttpMethod.DELETE, `/events/${inPath(propsValue.event)}`);
    return { deleted: true };
  },
});

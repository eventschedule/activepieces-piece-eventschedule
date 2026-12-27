import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { eventscheduleAuth } from '../common/auth';
import { apiRow, apiRows, inPath } from '../common/client';
import { eventProp, limitProp, quantitiesProp, scheduleProp } from '../common/props';
import { days, queryOf } from './events';

const saleId = Property.ShortText({
  displayName: 'Sale ID',
  description: 'The ID of the sale, as Find Sales or a trigger gives it',
  required: true,
});

export const createSale = createAction({
  auth: eventscheduleAuth,
  name: 'create_sale',
  classification: 'WRITE',
  displayName: 'Create Sale',
  description: 'Registers somebody for an event. A sale with a price starts out unpaid.',
  aiMetadata: {
    description:
      'Adds an order for an event. Tickets is an object of ticket type ID to quantity; Get Event lists the types. A sale with a price is unpaid until Mark Sale as Paid. Each call makes a new sale.',
    idempotent: false,
  },
  props: {
    event: eventProp,
    name: Property.ShortText({ displayName: 'Name', description: 'The name of the buyer', required: true }),
    email: Property.ShortText({ displayName: 'Email', description: 'The email address of the buyer', required: true }),
    tickets: quantitiesProp,
    event_date: Property.ShortText({
      displayName: 'Event Date',
      description: 'For an event that repeats: which date, such as 2027-03-14',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const { event, name, email, tickets, event_date } = propsValue;
    const chosen = Object.entries(tickets ?? {})
      .map(([id, quantity]) => [id, Number(quantity)] as const)
      .filter(([, quantity]) => quantity > 0);
    if (chosen.length === 0) throw new Error('Fill in a quantity for at least one ticket type');

    return await apiRow(auth.props, HttpMethod.POST, '/sales', {
      body: { event_id: event, name, email, tickets: Object.fromEntries(chosen), ...days({ event_date }) },
    });
  },
});

export const getSale = createAction({
  auth: eventscheduleAuth,
  name: 'get_sale',
  classification: 'READ',
  displayName: 'Get Sale',
  description: 'Gets one sale with its tickets.',
  aiMetadata: { description: 'Returns one sale by its ID, with buyer, status and tickets. Read-only.', idempotent: true },
  props: { sale_id: saleId },
  run: async ({ auth, propsValue }) =>
    await apiRow(auth.props, HttpMethod.GET, `/sales/${inPath(propsValue.sale_id)}`),
});

export const findSales = createAction({
  auth: eventscheduleAuth,
  name: 'find_sales',
  classification: 'SEARCH',
  displayName: 'Find Sales',
  description: 'Lists sales by buyer, status, schedule or date.',
  aiMetadata: { description: 'Lists sales of the account, filtered by any mix of the fields. Read-only.', idempotent: true },
  props: {
    schedule: scheduleProp(false, 'Only the sales of this schedule'),
    email: Property.ShortText({ displayName: 'Email', description: 'The email address of the buyer', required: false }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      options: {
        options: ['paid', 'unpaid', 'cancelled', 'refunded', 'expired'].map((value) => ({
          label: value[0].toUpperCase() + value.slice(1),
          value,
        })),
      },
    }),
    event_date: Property.ShortText({ displayName: 'Event Date', description: 'The date the tickets are for, such as 2027-03-14', required: false }),
    limit: limitProp,
  },
  async run({ auth, propsValue }) {
    const { schedule, limit, event_date, ...filters } = propsValue;
    const query = queryOf({ ...filters, subdomain: schedule, ...days({ event_date }) });
    return await apiRows(auth.props, '/sales', query, Math.max(1, limit));
  },
});

export const markSalePaid = createAction({
  auth: eventscheduleAuth,
  name: 'mark_sale_paid',
  classification: 'WRITE',
  displayName: 'Mark Sale as Paid',
  description: 'Says that an unpaid sale was paid, which sends the buyer their tickets.',
  aiMetadata: {
    description: 'Marks an unpaid sale as paid and emails the buyer the tickets. Only when the money really arrived.',
    idempotent: false,
  },
  props: { sale_id: saleId },
  run: async ({ auth, propsValue }) =>
    await apiRow(auth.props, HttpMethod.PUT, `/sales/${inPath(propsValue.sale_id)}`, { body: { action: 'mark_paid' } }),
});

export const cancelSale = createAction({
  auth: eventscheduleAuth,
  name: 'cancel_sale',
  classification: 'DESTRUCTIVE',
  displayName: 'Cancel Sale',
  description: 'Cancels a sale and frees its tickets. No money is sent back.',
  aiMetadata: {
    description: 'Cancels a sale and frees its places. It does not refund a payment.',
    idempotent: false,
  },
  props: { sale_id: saleId },
  run: async ({ auth, propsValue }) =>
    await apiRow(auth.props, HttpMethod.PUT, `/sales/${inPath(propsValue.sale_id)}`, { body: { action: 'cancel' } }),
});

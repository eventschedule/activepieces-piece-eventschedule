/** What Event Schedule sends, by kind of event, for building a flow before the first real one. */
const TIME = '2027-03-10T15:04:05+00:00';

const EVENT = {
  id: 'MTAwMDAx',
  url: 'https://blue-note.eventschedule.com/friday-night-jazz/MTAwMDAx',
  name: 'Friday Night Jazz',
  short_description: 'Two sets, with guests.',
  description: 'Doors open at seven.',
  starts_at: '2027-03-19 23:30:00',
  ends_at: '2027-03-20 02:00:00',
  duration: 2.5,
  is_draft: false,
  is_cancelled: false,
  cancelled_at: null,
  external_id: null,
  venue_id: 'MTAwMDAy',
  venue_name: 'The Cellar',
  venue_address1: '1 Main Street',
  flyer_image_url: null,
  tickets_enabled: true,
  tickets: [{ id: 'MTAwMDAz', type: 'General Admission', price: 20, quantity: 50, description: null }],
  ticket_currency_code: 'USD',
  payment_method: 'stripe',
  schedules: [{ id: 'MTAwMDA0', subdomain: 'blue-note', name: 'Blue Note', type: 'talent' }],
  created_at: TIME,
  updated_at: TIME,
};

const SALE = {
  id: 'MTAwMDA1',
  event_id: EVENT.id,
  event_name: EVENT.name,
  subdomain: 'blue-note',
  name: 'Nathan Smith',
  email: 'nathan@example.com',
  phone: null,
  event_date: '2027-03-19',
  status: 'paid',
  payment_method: 'stripe',
  payment_amount: 40,
  discount_amount: null,
  transaction_reference: 'pi_123',
  tickets: [
    { ticket_id: 'MTAwMDAz', quantity: 2, price: 20, type: 'General Admission', is_addon: false, is_pass: false },
  ],
  total_quantity: 2,
  created_at: TIME,
  updated_at: TIME,
};

const SCHEDULE = { id: 'MTAwMDA0', subdomain: 'blue-note', name: 'Blue Note', type: 'talent' };

const INSTALLMENT = {
  sequence: 2,
  amount: 20,
  outcome: 'settled',
  reference: 'pi_124',
};

export const SAMPLES = {
  event: EVENT,
  cancelledEvent: { ...EVENT, is_cancelled: true, cancelled_at: TIME },
  request: {
    event_id: EVENT.id,
    name: EVENT.name,
    starts_at: EVENT.starts_at,
    duration: EVENT.duration,
    timezone: 'America/New_York',
    venue_name: null,
    sub_schedule: null,
    requested_by: { name: 'Maya Jones', email: 'maya@example.com', phone: null },
    answers: [{ label: 'Room', value: 'Main hall' }],
    message: null,
    review_url: 'https://app.eventschedule.com/blue-note/requests',
    schedule: SCHEDULE,
  },
  sale: SALE,
  newSale: { ...SALE, status: 'unpaid', transaction_reference: null },
  cancelledSale: { ...SALE, status: 'cancelled' },
  refundedSale: { ...SALE, status: 'refunded' },
  installmentPaid: { ...SALE, installment: INSTALLMENT },
  installmentFailed: { ...SALE, installment: { ...INSTALLMENT, outcome: 'failed', reference: null } },
  booking: { ...SALE, booked_event_id: EVENT.id, booked_event_date: '2027-03-19' },
  feedback: {
    event_id: EVENT.id,
    event_name: EVENT.name,
    event_date: '2027-03-19',
    attendee_name: SALE.name,
    attendee_email: SALE.email,
    rating: 5,
    comment: 'A lovely evening.',
  },
  follower: { name: 'Maya Jones', email: 'maya@example.com', followed_at: TIME, schedule: SCHEDULE },
  subscriber: {
    name: 'Maya Jones',
    email: 'maya@example.com',
    language: 'en',
    source: 'form',
    confirmed_at: TIME,
    schedule: SCHEDULE,
  },
};

export const sampleOf = (event: string, data: Record<string, unknown>) => ({ event, timestamp: TIME, data });

import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { DropdownState, Property } from '@activepieces/pieces-framework';
import { eventscheduleAuth } from './auth';
import { apiRequest, apiRows, AuthProps, inPath, Row } from './client';

const LIST_SIZE = 100;

/** The options of a list, or the reason there are none. */
async function options<T>(
  auth: { props: AuthProps } | undefined,
  load: (auth: AuthProps) => Promise<DropdownState<T>['options']>
): Promise<DropdownState<T>> {
  if (!auth) return { disabled: true, options: [], placeholder: 'Connect your account first' };
  try {
    return { disabled: false, options: await load(auth.props) };
  } catch (error) {
    const placeholder = error instanceof Error ? error.message : 'The list could not be loaded';
    return { disabled: true, options: [], placeholder };
  }
}

const search = (searchValue: string | undefined): QueryParams => (searchValue ? { name: searchValue } : {});
const scheduleOption = (schedule: Row) => ({
  label: String(schedule['name'] || schedule['subdomain']),
  value: String(schedule['subdomain']),
});

export const scheduleProp = <R extends boolean>(required: R, description = 'The schedule to work on') =>
  Property.Dropdown<string, R, typeof eventscheduleAuth>({
    auth: eventscheduleAuth,
    displayName: 'Schedule',
    description,
    required,
    refreshers: [],
    refreshOnSearch: true,
    options: async ({ auth }, { searchValue }) =>
      options(auth, async (props) =>
        (await apiRows(props, '/schedules', search(searchValue), LIST_SIZE)).map(scheduleOption)
      ),
  });

export const eventProp = Property.Dropdown<string, true, typeof eventscheduleAuth>({
  auth: eventscheduleAuth,
  displayName: 'Event',
  description: 'The event to work on',
  required: true,
  refreshers: [],
  refreshOnSearch: true,
  options: async ({ auth }, { searchValue }) =>
    options(auth, async (props) =>
      (await apiRows(props, '/events', search(searchValue), LIST_SIZE)).map((event) => ({
        label: `${event['name']} (${String(event['starts_at'] ?? '').slice(0, 10) || 'no date'})`,
        value: String(event['id']),
      }))
    ),
});

export const venueProp = Property.Dropdown<string, false, typeof eventscheduleAuth>({
  auth: eventscheduleAuth,
  displayName: 'Venue',
  description: 'One of the venue schedules you run',
  required: false,
  refreshers: [],
  options: async ({ auth }) =>
    options(auth, async (props) =>
      (await apiRows(props, '/schedules', { type: 'venue' })).map((venue) => ({
        label: String(venue['name']),
        value: String(venue['id']),
      }))
    ),
});

/** The categories of the chosen schedule, which may have renamed them, or everybody's. */
export const categoryProp = Property.Dropdown<number, false, typeof eventscheduleAuth>({
  auth: eventscheduleAuth,
  displayName: 'Category',
  description: 'The kind of event',
  required: false,
  refreshers: ['schedule'],
  options: async ({ auth, schedule }) =>
    options(auth, async (props) => {
      const path = schedule ? `/categories/${inPath(schedule)}` : '/categories';
      const { data } = await apiRequest(props, HttpMethod.GET, path);
      return (data as Row[]).map((row) => ({ label: String(row['name']), value: Number(row['id']) }));
    }),
});

export const subScheduleProp = Property.Dropdown<string, false, typeof eventscheduleAuth>({
  auth: eventscheduleAuth,
  displayName: 'Sub-schedule',
  description: 'The part of the schedule to put the event in',
  required: false,
  refreshers: ['schedule'],
  options: async ({ auth, schedule }) => {
    if (!schedule) return { disabled: true, options: [], placeholder: 'Choose a schedule first' };
    return options(auth, async (props) => {
      const { data } = await apiRequest(props, HttpMethod.GET, `/schedules/${inPath(schedule)}/groups`);
      return (data as Row[]).map((row) => ({ label: String(row['name']), value: String(row['slug']) }));
    });
  },
});

/** One number for each ticket type the chosen event sells, keyed by the ID of the type. */
export const quantitiesProp = Property.DynamicProperties({
  auth: eventscheduleAuth,
  displayName: 'Tickets',
  description: 'How many of each ticket type',
  required: true,
  refreshers: ['event'],
  props: async ({ auth, event }) => {
    if (!auth || !event) return {};
    const { data } = await apiRequest(auth.props, HttpMethod.GET, `/events/${inPath(event)}`);
    const tickets = ((data as Row)['tickets'] ?? []) as Row[];
    return Object.fromEntries(
      tickets.map((ticket) => [
        String(ticket['id']),
        Property.Number({
          displayName: String(ticket['type'] || 'Ticket'),
          description: 'How many of this ticket type',
          required: false,
        }),
      ])
    );
  },
});

export const limitProp = Property.Number({
  displayName: 'Limit',
  description: 'The most to return',
  required: true,
  defaultValue: 50,
});

export const timeZoneProp = (description: string) =>
  Property.ShortText({
    displayName: 'Time Zone',
    description,
    required: false,
    placeholder: 'America/New_York',
  });

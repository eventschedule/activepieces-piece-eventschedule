import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { eventscheduleAuth } from '../common/auth';
import { apiRow, apiRows, inPath } from '../common/client';
import { limitProp, scheduleProp } from '../common/props';
import { queryOf } from './events';

export const getSchedule = createAction({
  auth: eventscheduleAuth,
  name: 'get_schedule',
  classification: 'READ',
  displayName: 'Get Schedule',
  description: 'Gets one schedule with its address, time zone and settings.',
  aiMetadata: { description: 'Returns one schedule by its subdomain. Read-only.', idempotent: true },
  props: { schedule: scheduleProp(true) },
  run: async ({ auth, propsValue }) =>
    await apiRow(auth.props, HttpMethod.GET, `/schedules/${inPath(propsValue.schedule)}`),
});

export const findSchedules = createAction({
  auth: eventscheduleAuth,
  name: 'find_schedules',
  classification: 'SEARCH',
  displayName: 'Find Schedules',
  description: 'Lists the schedules of the account.',
  aiMetadata: {
    description: 'Lists the schedules the account runs. Other actions take the subdomain of one. Read-only.',
    idempotent: true,
  },
  props: {
    name: Property.ShortText({ displayName: 'Name', description: 'Schedules with this text in their name', required: false }),
    type: Property.StaticDropdown({
      displayName: 'Type',
      required: false,
      options: {
        options: [
          { label: 'Event schedule', value: 'talent' },
          { label: 'Venue', value: 'venue' },
          { label: 'Curator', value: 'curator' },
        ],
      },
    }),
    limit: limitProp,
  },
  async run({ auth, propsValue }) {
    const { limit, ...filters } = propsValue;
    return await apiRows(auth.props, '/schedules', queryOf(filters), Math.max(1, limit));
  },
});

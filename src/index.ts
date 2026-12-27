import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import * as events from './lib/actions/events';
import * as sales from './lib/actions/sales';
import * as schedules from './lib/actions/schedules';
import { eventscheduleAuth } from './lib/common/auth';
import { triggers } from './lib/triggers';

export const eventschedule = createPiece({
  displayName: 'Event Schedule',
  description: 'Share your events, sell tickets and check people in at the door',
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://eventschedule.com/images/favicon.png',
  categories: [PieceCategory.PRODUCTIVITY, PieceCategory.COMMERCE],
  authors: ['hillelcoren'],
  auth: eventscheduleAuth,
  actions: [
    events.createEvent,
    events.upsertEvent,
    events.updateEvent,
    events.getEvent,
    events.findEvents,
    events.cancelEvent,
    events.deleteEvent,
    sales.createSale,
    sales.getSale,
    sales.findSales,
    sales.markSalePaid,
    sales.cancelSale,
    schedules.getSchedule,
    schedules.findSchedules,
  ],
  triggers,
});

# Event Schedule for Activepieces

[Event Schedule](https://eventschedule.com) is an open-source platform for sharing events and selling tickets. This piece lets your [Activepieces](https://www.activepieces.com) flows add events, register people and act on every sale.

It works with eventschedule.com and with your own install.

## Install

In Activepieces, open **Settings > My Pieces > Install Piece**, choose **NPM Registry** and enter:

- Name: `@eventschedule/piece-eventschedule`
- Version: the latest one listed on npm

## Connect

1. In Event Schedule, open **Settings > Developers**, turn API access on and copy the key. It is shown once and lasts a year. On eventschedule.com the API needs a schedule on the Pro plan.
2. In Activepieces, add an Event Schedule connection and paste the key.
3. If you run Event Schedule yourself, change the Base URL to the address of your install.

## Triggers

Sale Paid, Sale Created, Sale Cancelled, Sale Refunded, Attendee Checked In, Pass Booking Created, Pass Booking Cancelled, Installment Paid, Installment Failed, Event Published, Event Updated, Event Cancelled, Event Deleted, Event Requested, Feedback Submitted, New Follower, New Subscriber.

A trigger adds a webhook to your account when its flow is published and takes it away when the flow is turned off. Every delivery is signed, and one whose signature does not match starts nothing.

Triggers need Event Schedule 1.0.160 or later. Event Schedule sends to public addresses only, so an Activepieces on your own network needs a public address in `AP_FRONTEND_URL`.

## Actions

- **Events**: Create, Create or Update (by your own External ID), Update, Get, Find, Cancel, Delete
- **Sales**: Create, Get, Find, Mark as Paid, Cancel
- **Schedules**: Get, Find

Times you give without an offset are read in the time zone of the schedule. Times that come back are in UTC.

## Development

A piece is built inside the Activepieces repository. Clone it, put this repository in `packages/pieces/community/eventschedule`, then:

```bash
bun install
npm run build-piece eventschedule
```

`.github/workflows/ci.yml` does the same, runs the unit tests, and then runs the packed piece in a real Activepieces against a real Event Schedule.

## License

[MIT](LICENSE)

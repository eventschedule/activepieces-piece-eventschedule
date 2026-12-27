import { createHmac, timingSafeEqual } from 'crypto';

/** Whether Event Schedule signed exactly these bytes with this webhook's secret. */
export function isSigned(
  rawBody: unknown,
  header: unknown,
  secret: unknown,
): boolean {
  if (typeof rawBody !== 'string' && !Buffer.isBuffer(rawBody)) return false;
  if (typeof header !== 'string' || typeof secret !== 'string' || !secret) {
    return false;
  }

  const expected = Buffer.from(
    `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`,
  );
  const received = Buffer.from(header);

  return expected.length === received.length && timingSafeEqual(expected, received);
}

import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Build a signature header value: `sha256=<hex>`.
 * Used when forwarding an event to an endpoint that has a secret configured.
 */
export function signPayload(payload: string, secret: string): string {
  const sig = createHmac('sha256', secret).update(payload).digest('hex');
  return `sha256=${sig}`;
}

/**
 * Verify an incoming webhook signature.
 * Returns true only when the computed sig matches the provided one.
 */
export function verifySignature(
  payload: string,
  secret: string,
  provided: string,
): boolean {
  const expected = signPayload(payload, secret);
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

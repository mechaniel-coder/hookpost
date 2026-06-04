import { fetch } from 'undici';
import type { Job } from 'bullmq';
import { db } from '../lib/db';
import type { DeliveryJobData } from '../lib/queue';

const DELIVERY_TIMEOUT_MS = 10_000;

/**
 * BullMQ job processor — called for each delivery attempt.
 * BullMQ handles retries + backoff automatically on thrown errors.
 */
export async function processDelivery(
  job: Job<DeliveryJobData>,
): Promise<void> {
  const { deliveryId, targetUrl, payload, headers } = job.data;

  await db.delivery.update({
    where: { id: deliveryId },
    data: { status: 'DELIVERING', lastAttemptAt: new Date() },
  });

  let responseCode: number | null = null;
  let responseBody: string | null = null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      DELIVERY_TIMEOUT_MS,
    );

    const res = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timer);

    responseCode = res.status;
    responseBody = (await res.text()).slice(0, 4096);

    if (res.ok) {
      await db.delivery.update({
        where: { id: deliveryId },
        data: {
          status: 'DELIVERED',
          responseCode,
          responseBody,
          attemptCount: { increment: 1 },
        },
      });
      return;
    }

    // Non-2xx — throw so BullMQ retries
    throw new Error(`Target returned ${responseCode}: ${responseBody}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isLastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 5);

    await db.delivery.update({
      where: { id: deliveryId },
      data: {
        status: isLastAttempt ? 'DEAD' : 'FAILED',
        responseCode,
        responseBody,
        error: message,
        attemptCount: { increment: 1 },
        nextRetryAt: isLastAttempt ? null : new Date(Date.now() + 5_000),
      },
    });

    // Re-throw so BullMQ knows to retry
    throw err;
  }
}

import { Queue, Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

export const redisConnection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null, // required by BullMQ
});

export const DELIVERY_QUEUE = 'webhook-deliveries';

export const deliveryQueue = new Queue(DELIVERY_QUEUE, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 5,
    backoff: {
      type: 'exponential',
      delay: 5_000, // 5 s, 10 s, 20 s, 40 s, 80 s
    },
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 500 },
  },
});

export type DeliveryJobData = {
  deliveryId: string;
  targetUrl: string;
  payload: unknown;
  headers: Record<string, string>;
  secret: string | null;
};

let _worker: Worker | null = null;

export function startWorker(
  processor: (job: Job<DeliveryJobData>) => Promise<void>,
): Worker<DeliveryJobData> {
  _worker = new Worker<DeliveryJobData>(DELIVERY_QUEUE, processor, {
    connection: redisConnection,
    concurrency: 10,
  });
  return _worker;
}

export async function stopQueue(): Promise<void> {
  await _worker?.close();
  await deliveryQueue.close();
  redisConnection.disconnect();
}

import './setup';

jest.mock('../src/lib/db', () => ({
  db: {
    delivery: {
      update: jest.fn(),
    },
  },
}));

jest.mock('undici', () => ({
  fetch: jest.fn(),
}));

import { db } from '../src/lib/db';
import { fetch } from 'undici';
import { processDelivery } from '../src/services/delivery.service';
import type { Job } from 'bullmq';

const mockDb = db as jest.Mocked<typeof db>;
const mockFetch = fetch as jest.MockedFunction<typeof fetch>;

function makeJob(
  data: Record<string, unknown>,
  attemptsMade = 0,
  attempts = 5,
): Job {
  return {
    data,
    attemptsMade,
    opts: { attempts },
  } as unknown as Job;
}

beforeEach(() => jest.clearAllMocks());

describe('processDelivery', () => {
  const baseData = {
    deliveryId: 'del-1',
    targetUrl: 'https://target.test/hook',
    payload: { event: 'test' },
    headers: { 'content-type': 'application/json' },
    secret: null,
  };

  it('marks delivery DELIVERED on 2xx response', async () => {
    (mockDb.delivery.update as jest.Mock).mockResolvedValue({});
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => 'ok',
    } as Awaited<ReturnType<typeof fetch>>);

    const job = makeJob(baseData);
    await processDelivery(job);

    expect(mockDb.delivery.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'DELIVERED', responseCode: 200 }),
      }),
    );
  });

  it('marks delivery FAILED (not DEAD) on non-2xx when retries remain', async () => {
    (mockDb.delivery.update as jest.Mock).mockResolvedValue({});
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => 'Internal Server Error',
    } as Awaited<ReturnType<typeof fetch>>);

    const job = makeJob(baseData, 0, 5);

    await expect(processDelivery(job)).rejects.toThrow('500');

    expect(mockDb.delivery.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED' }),
      }),
    );
  });

  it('marks delivery DEAD on last attempt', async () => {
    (mockDb.delivery.update as jest.Mock).mockResolvedValue({});
    mockFetch.mockResolvedValue({
      ok: false,
      status: 503,
      text: async () => 'Service Unavailable',
    } as Awaited<ReturnType<typeof fetch>>);

    // attemptsMade = 4 means this is the 5th (last) attempt
    const job = makeJob(baseData, 4, 5);

    await expect(processDelivery(job)).rejects.toThrow('503');

    expect(mockDb.delivery.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'DEAD', nextRetryAt: null }),
      }),
    );
  });

  it('marks delivery FAILED on network error when retries remain', async () => {
    (mockDb.delivery.update as jest.Mock).mockResolvedValue({});
    mockFetch.mockRejectedValue(new Error('ECONNREFUSED'));

    const job = makeJob(baseData, 1, 5);

    await expect(processDelivery(job)).rejects.toThrow('ECONNREFUSED');

    expect(mockDb.delivery.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED', error: 'ECONNREFUSED' }),
      }),
    );
  });
});

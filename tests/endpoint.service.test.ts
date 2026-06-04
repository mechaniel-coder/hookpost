import './setup';

// Mock DB before importing the service
jest.mock('../src/lib/db', () => ({
  db: {
    endpoint: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    event: {
      create: jest.fn(),
    },
    delivery: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
  },
}));

// Mock BullMQ queue
jest.mock('../src/lib/queue', () => ({
  deliveryQueue: {
    add: jest.fn().mockResolvedValue(undefined),
  },
}));

import { db } from '../src/lib/db';
import { deliveryQueue } from '../src/lib/queue';
import {
  listEndpoints,
  getEndpoint,
  createEndpoint,
  updateEndpoint,
  deleteEndpoint,
  ingestEvent,
  listDeliveries,
} from '../src/services/endpoint.service';

const mockDb = db as jest.Mocked<typeof db>;
const mockQueue = deliveryQueue as jest.Mocked<typeof deliveryQueue>;

beforeEach(() => jest.clearAllMocks());

describe('Endpoint service', () => {
  it('listEndpoints returns all endpoints ordered by createdAt desc', async () => {
    const endpoints = [{ id: '1', name: 'Test', targetUrl: 'https://example.com' }];
    (mockDb.endpoint.findMany as jest.Mock).mockResolvedValue(endpoints);
    const result = await listEndpoints();
    expect(result).toEqual(endpoints);
    expect(mockDb.endpoint.findMany).toHaveBeenCalledWith({
      orderBy: { createdAt: 'desc' },
    });
  });

  it('getEndpoint returns null for unknown id', async () => {
    (mockDb.endpoint.findUnique as jest.Mock).mockResolvedValue(null);
    const result = await getEndpoint('missing');
    expect(result).toBeNull();
  });

  it('createEndpoint persists and returns the new record', async () => {
    const input = { name: 'My Hook', targetUrl: 'https://hook.test/cb' };
    const created = { id: 'uuid-1', ...input, secret: null, enabled: true };
    (mockDb.endpoint.create as jest.Mock).mockResolvedValue(created);
    const result = await createEndpoint(input);
    expect(result).toEqual(created);
    expect(mockDb.endpoint.create).toHaveBeenCalledWith({ data: input });
  });

  it('updateEndpoint patches fields', async () => {
    const patched = { id: 'uuid-1', name: 'Updated', targetUrl: 'https://hook.test/cb' };
    (mockDb.endpoint.update as jest.Mock).mockResolvedValue(patched);
    const result = await updateEndpoint('uuid-1', { name: 'Updated' });
    expect(result.name).toBe('Updated');
  });

  it('deleteEndpoint calls db.endpoint.delete', async () => {
    (mockDb.endpoint.delete as jest.Mock).mockResolvedValue({ id: 'uuid-1' });
    await deleteEndpoint('uuid-1');
    expect(mockDb.endpoint.delete).toHaveBeenCalledWith({ where: { id: 'uuid-1' } });
  });
});

describe('ingestEvent', () => {
  it('creates event + delivery records and enqueues a job per endpoint', async () => {
    const endpoints = [
      { id: 'ep-1', name: 'Hook A', targetUrl: 'https://a.test/cb', secret: null, enabled: true },
      { id: 'ep-2', name: 'Hook B', targetUrl: 'https://b.test/cb', secret: 'sec-123', enabled: true },
    ];
    (mockDb.endpoint.findMany as jest.Mock).mockResolvedValue(endpoints);
    (mockDb.event.create as jest.Mock).mockResolvedValue({ id: 'evt-1' });
    (mockDb.delivery.create as jest.Mock)
      .mockResolvedValueOnce({ id: 'del-1' })
      .mockResolvedValueOnce({ id: 'del-2' });

    const result = await ingestEvent('github', 'push', { ref: 'main' }, {});

    expect(result.eventId).toBe('evt-1');
    expect(result.deliveryIds).toHaveLength(2);
    expect(mockQueue.add).toHaveBeenCalledTimes(2);
  });

  it('sets x-hookpost-signature header when endpoint has a secret', async () => {
    const endpoint = {
      id: 'ep-1',
      name: 'Signed',
      targetUrl: 'https://signed.test/cb',
      secret: 'my-secret-key',
      enabled: true,
    };
    (mockDb.endpoint.findMany as jest.Mock).mockResolvedValue([endpoint]);
    (mockDb.event.create as jest.Mock).mockResolvedValue({ id: 'evt-2' });
    (mockDb.delivery.create as jest.Mock).mockResolvedValue({ id: 'del-3' });

    await ingestEvent('stripe', 'payment.succeeded', { amount: 100 }, {});

    const [, jobData] = (mockQueue.add as jest.Mock).mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(jobData.headers['x-hookpost-signature']).toMatch(/^sha256=[a-f0-9]{64}$/);
  });

  it('does NOT set signature header when endpoint has no secret', async () => {
    const endpoint = {
      id: 'ep-2',
      name: 'Unsigned',
      targetUrl: 'https://unsigned.test/cb',
      secret: null,
      enabled: true,
    };
    (mockDb.endpoint.findMany as jest.Mock).mockResolvedValue([endpoint]);
    (mockDb.event.create as jest.Mock).mockResolvedValue({ id: 'evt-3' });
    (mockDb.delivery.create as jest.Mock).mockResolvedValue({ id: 'del-4' });

    await ingestEvent('test', 'ping', {}, {});

    const [, jobData] = (mockQueue.add as jest.Mock).mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(jobData.headers['x-hookpost-signature']).toBeUndefined();
  });

  it('returns empty deliveryIds when no endpoints are enabled', async () => {
    (mockDb.endpoint.findMany as jest.Mock).mockResolvedValue([]);
    (mockDb.event.create as jest.Mock).mockResolvedValue({ id: 'evt-4' });

    const result = await ingestEvent('test', 'noop', {}, {});

    expect(result.deliveryIds).toHaveLength(0);
    expect(mockQueue.add).not.toHaveBeenCalled();
  });

  it('listDeliveries returns up to 100 records ordered by createdAt desc', async () => {
    const deliveries = [{ id: 'd1', status: 'DELIVERED' }];
    (mockDb.delivery.findMany as jest.Mock).mockResolvedValue(deliveries);
    const result = await listDeliveries('ep-1');
    expect(result).toEqual(deliveries);
    expect(mockDb.delivery.findMany).toHaveBeenCalledWith({
      where: { endpointId: 'ep-1' },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  });
});

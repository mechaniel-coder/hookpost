import { db } from '../lib/db';
import { deliveryQueue } from '../lib/queue';
import { signPayload } from '../lib/hmac';
import type { CreateEndpointInput, UpdateEndpointInput } from '../lib/schemas';

export async function listEndpoints() {
  return db.endpoint.findMany({ orderBy: { createdAt: 'desc' } });
}

export async function getEndpoint(id: string) {
  return db.endpoint.findUnique({ where: { id } });
}

export async function createEndpoint(data: CreateEndpointInput) {
  return db.endpoint.create({ data });
}

export async function updateEndpoint(id: string, data: UpdateEndpointInput) {
  return db.endpoint.update({ where: { id }, data });
}

export async function deleteEndpoint(id: string) {
  return db.endpoint.delete({ where: { id } });
}

/**
 * Ingest an incoming event, persist it, and enqueue delivery jobs
 * for every enabled endpoint.
 */
export async function ingestEvent(
  source: string,
  eventType: string,
  payload: Record<string, unknown>,
  incomingHeaders: Record<string, string>,
) {
  const endpoints = await db.endpoint.findMany({ where: { enabled: true } });

  // Persist event
  const event = await db.event.create({
    data: {
      source,
      eventType,
      payload: payload as object,
      headers: incomingHeaders as object,
    },
  });

  // Create a Delivery row and enqueue a job for each enabled endpoint
  const jobs = await Promise.all(
    endpoints.map(async (endpoint) => {
      const delivery = await db.delivery.create({
        data: {
          eventId: event.id,
          endpointId: endpoint.id,
          status: 'PENDING',
        },
      });

      const bodyStr = JSON.stringify(payload);
      const outgoingHeaders: Record<string, string> = {
        'content-type': 'application/json',
        'x-hookpost-event': eventType,
        'x-hookpost-delivery': delivery.id,
      };
      if (endpoint.secret) {
        outgoingHeaders['x-hookpost-signature'] = signPayload(
          bodyStr,
          endpoint.secret,
        );
      }

      await deliveryQueue.add(
        `deliver-${delivery.id}`,
        {
          deliveryId: delivery.id,
          targetUrl: endpoint.targetUrl,
          payload,
          headers: outgoingHeaders,
          secret: endpoint.secret,
        },
        { jobId: delivery.id },
      );

      return delivery.id;
    }),
  );

  return { eventId: event.id, deliveryIds: jobs };
}

export async function listDeliveries(endpointId: string) {
  return db.delivery.findMany({
    where: { endpointId },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
}

export async function getDelivery(id: string) {
  return db.delivery.findUnique({ where: { id } });
}

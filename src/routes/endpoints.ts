import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import {
  listEndpoints,
  getEndpoint,
  createEndpoint,
  updateEndpoint,
  deleteEndpoint,
  listDeliveries,
  getDelivery,
} from '../services/endpoint.service';
import {
  CreateEndpointSchema,
  UpdateEndpointSchema,
} from '../lib/schemas';

export async function endpointRoutes(app: FastifyInstance): Promise<void> {
  // GET /endpoints
  app.get('/endpoints', async (_req, reply) => {
    const endpoints = await listEndpoints();
    return reply.send(endpoints);
  });

  // GET /endpoints/:id
  app.get<{ Params: { id: string } }>(
    '/endpoints/:id',
    async (req, reply) => {
      const endpoint = await getEndpoint(req.params.id);
      if (!endpoint) return reply.status(404).send({ error: 'Not found' });
      return reply.send(endpoint);
    },
  );

  // POST /endpoints
  app.post('/endpoints', async (req, reply) => {
    try {
      const data = CreateEndpointSchema.parse(req.body);
      const endpoint = await createEndpoint(data);
      return reply.status(201).send(endpoint);
    } catch (err) {
      if (err instanceof ZodError) {
        return reply.status(400).send({ error: err.errors });
      }
      throw err;
    }
  });

  // PATCH /endpoints/:id
  app.patch<{ Params: { id: string } }>(
    '/endpoints/:id',
    async (req, reply) => {
      try {
        const data = UpdateEndpointSchema.parse(req.body);
        const endpoint = await updateEndpoint(req.params.id, data);
        return reply.send(endpoint);
      } catch (err) {
        if (err instanceof ZodError) {
          return reply.status(400).send({ error: err.errors });
        }
        throw err;
      }
    },
  );

  // DELETE /endpoints/:id
  app.delete<{ Params: { id: string } }>(
    '/endpoints/:id',
    async (req, reply) => {
      await deleteEndpoint(req.params.id);
      return reply.status(204).send();
    },
  );

  // GET /endpoints/:id/deliveries
  app.get<{ Params: { id: string } }>(
    '/endpoints/:id/deliveries',
    async (req, reply) => {
      const endpoint = await getEndpoint(req.params.id);
      if (!endpoint) return reply.status(404).send({ error: 'Not found' });
      const deliveries = await listDeliveries(req.params.id);
      return reply.send(deliveries);
    },
  );

  // GET /deliveries/:id
  app.get<{ Params: { id: string } }>(
    '/deliveries/:id',
    async (req, reply) => {
      const delivery = await getDelivery(req.params.id);
      if (!delivery) return reply.status(404).send({ error: 'Not found' });
      return reply.send(delivery);
    },
  );
}

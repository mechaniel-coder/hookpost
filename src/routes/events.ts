import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { IngestEventSchema } from '../lib/schemas';
import { ingestEvent } from '../services/endpoint.service';

export async function eventRoutes(app: FastifyInstance): Promise<void> {
  /**
   * POST /ingest
   * Receives an event, stores it, and fans out delivery jobs to all enabled endpoints.
   *
   * Body: { source, eventType, payload }
   */
  app.post('/ingest', async (req, reply) => {
    try {
      const { source, eventType, payload } = IngestEventSchema.parse(req.body);

      // Forward a subset of safe incoming headers to delivery metadata
      const incomingHeaders: Record<string, string> = {};
      const forward = ['content-type', 'user-agent', 'x-request-id'];
      for (const key of forward) {
        const val = req.headers[key];
        if (typeof val === 'string') incomingHeaders[key] = val;
      }

      const result = await ingestEvent(source, eventType, payload, incomingHeaders);
      return reply.status(202).send(result);
    } catch (err) {
      if (err instanceof ZodError) {
        return reply.status(400).send({ error: err.errors });
      }
      throw err;
    }
  });
}

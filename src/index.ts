import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { endpointRoutes } from './routes/endpoints';
import { eventRoutes } from './routes/events';
import { startWorker, stopQueue } from './lib/queue';
import { processDelivery } from './services/delivery.service';
import { db } from './lib/db';

const app = Fastify({ logger: true });

async function bootstrap() {
  // Plugins
  await app.register(cors);
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  // Routes
  await app.register(endpointRoutes);
  await app.register(eventRoutes);

  // Health
  app.get('/health', async () => ({ status: 'ok', ts: new Date().toISOString() }));

  // Start BullMQ worker
  const worker = startWorker(processDelivery);

  worker.on('failed', (job, err) => {
    app.log.error({ jobId: job?.id, err }, 'Delivery job failed');
  });

  // Graceful shutdown
  const shutdown = async () => {
    app.log.info('Shutting down...');
    await stopQueue();
    await db.$disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  const port = parseInt(process.env.PORT ?? '3000', 10);
  await app.listen({ port, host: '0.0.0.0' });
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});

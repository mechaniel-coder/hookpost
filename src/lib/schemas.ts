import { z } from 'zod';

export const CreateEndpointSchema = z.object({
  name: z.string().min(1).max(100),
  targetUrl: z.string().url(),
  secret: z.string().min(8).optional(),
});

export const UpdateEndpointSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  targetUrl: z.string().url().optional(),
  secret: z.string().min(8).nullable().optional(),
  enabled: z.boolean().optional(),
});

export const IngestEventSchema = z.object({
  source: z.string().min(1).max(100),
  eventType: z.string().min(1).max(100),
  payload: z.record(z.unknown()),
});

export type CreateEndpointInput = z.infer<typeof CreateEndpointSchema>;
export type UpdateEndpointInput = z.infer<typeof UpdateEndpointSchema>;
export type IngestEventInput = z.infer<typeof IngestEventSchema>;

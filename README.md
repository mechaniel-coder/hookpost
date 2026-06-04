# HookPost

A reliable **webhook delivery service** built with TypeScript, Fastify, BullMQ, and PostgreSQL. Register endpoints, receive events, and let HookPost handle fan-out delivery with automatic retries, exponential backoff, and HMAC signature verification.

## Features

- **Event ingestion** — `POST /ingest` accepts events and fans them out to all enabled endpoints
- **Async delivery queue** — BullMQ-powered job queue with Redis; workers process deliveries concurrently
- **Automatic retries** — Exponential backoff (5 s → 10 s → 20 s → 40 s → 80 s), up to 5 attempts
- **HMAC signing** — Optional `sha256=<hex>` `X-HookPost-Signature` header for endpoint verification
- **Delivery logs** — Full history of every attempt: status, HTTP response code, response body, error
- **REST API** — CRUD for endpoints, delivery log queries

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 22 + TypeScript 5.7 |
| HTTP server | Fastify v5 |
| Queue | BullMQ v5 + Redis 7 |
| Database | PostgreSQL 16 + Prisma ORM v5 |
| HTTP client | undici v7 |
| Validation | Zod |
| Tests | Jest + ts-jest (19 tests) |
| Containers | Docker + Docker Compose |

## API Reference

### Events

| Method | Path | Description |
|---|---|---|
| `POST` | `/ingest` | Receive an event and fan out to all enabled endpoints |

**`POST /ingest` body:**
```json
{
  "source": "github",
  "eventType": "push",
  "payload": { "ref": "refs/heads/main" }
}
```

**Response `202 Accepted`:**
```json
{
  "eventId": "uuid",
  "deliveryIds": ["uuid", "uuid"]
}
```

### Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/endpoints` | List all endpoints |
| `POST` | `/endpoints` | Create an endpoint |
| `GET` | `/endpoints/:id` | Get an endpoint |
| `PATCH` | `/endpoints/:id` | Update an endpoint |
| `DELETE` | `/endpoints/:id` | Delete an endpoint |
| `GET` | `/endpoints/:id/deliveries` | List delivery attempts |
| `GET` | `/deliveries/:id` | Get a single delivery |

**`POST /endpoints` body:**
```json
{
  "name": "My Service",
  "targetUrl": "https://myservice.example.com/hooks",
  "secret": "optional-signing-secret"
}
```

### Health

`GET /health` → `{ "status": "ok", "ts": "2026-01-01T00:00:00.000Z" }`

## Delivery Lifecycle

```
PENDING → DELIVERING → DELIVERED
                    ↘ FAILED (retried)
                    ↘ DEAD (all attempts exhausted)
```

Retries use exponential backoff: `5s * 2^(attempt - 1)`.

## HMAC Verification

When an endpoint has a `secret`, HookPost sends:
```
X-HookPost-Signature: sha256=<hmac-sha256-hex>
```

Computed as `HMAC-SHA256(JSON.stringify(payload), secret)`.

## Local Development

```bash
cp .env.example .env          # configure secrets
docker compose up -d          # start postgres + redis
npm install
npx prisma db push            # apply schema
npm run dev                   # tsx watch
```

```bash
npm test                      # 19 unit tests
npm run build                 # compile to dist/
```

# Halliance Platform

[![CI](https://github.com/McDonnies/halliance-platform-public/actions/workflows/ci.yml/badge.svg)](https://github.com/McDonnies/halliance-platform-public/actions/workflows/ci.yml)

A TypeScript integration platform I built for a US e-commerce company selling on multiple channels: a public **Fastify gateway** in front of a set of internal Node services, shared **typed API-client packages**, and a modular **integrations service** that connects HubSpot CRM with Aircall telephony, eBay, Instagram/Meta, and Zoho SalesIQ.

> This is a sanitized copy of a production monorepo. Credentials, live domains, and business identifiers have been replaced with placeholders; two internal services that live in separate repositories (`cin7-hubspot`, `hs-openai-sales-helper`) are referenced by the gateway but not included here. Everything else — architecture, business logic, infrastructure code — is the real system.
>
> Commit history was squashed when this copy was sanitized — the upstream repository is private.

### Where this snapshot sits

This mirror is frozen at the state of **2 July 2026**, and the layout you see here
is the one that was in production then: a single monorepo holding the gateway, the
shared packages and the integrations service side by side.

The upstream has moved on since. It was split into two repositories — one for the
gateway and its shared packages, one for the integrations service — and inside the
integrations service the flat module list was reorganised into modules with
submodules: `deal-tags` now lives under `aircall-hubspot/submodules/`, contact
merging under `hubspot-merge/submodules/`, and three integrations were added
(Amazon, Etsy, and a site lead intake).

The snapshot is deliberately not chased forward: the two repositories no longer
compose into one tree, so refreshing it would mean rebuilding the mirror rather
than updating it.

## Layout

```
apps/
├── gateway/                    # Public entrypoint: routes /:app/* to internal services
└── halliance-hs-integrations/  # Integrations service: 7 modules around HubSpot
packages/
├── api-clients/                # Typed clients: HubSpot, Aircall, eBay, Cin7, OpenAI, Zoho SalesIQ, Meta
├── logger/                     # Structured pino-based logger with error context
└── prisma-db/                  # Prisma schemas + migration tooling (multi-schema)
deploy/                         # pm2 ecosystem config (also runs under systemd in prod)
```

## Gateway (`apps/gateway`)

One external HTTP entrypoint. Requests to `/:app/webhook/*` and `/:app/api/*` are proxied to the configured internal service over localhost, with the app prefix stripped so each service owns its own routing. Raw webhook bodies are preserved and forwarded base64-encoded in a header so downstream services can verify provider signatures (Meta, eBay) against the exact bytes received — a body re-serialized by a proxy would fail HMAC verification.

## Integrations service (`apps/halliance-hs-integrations`)

Each integration is an isolated module with a hexagonal-ish layout (`application/use-cases`, `domain`, `infrastructure`):

| Module | What it does |
|--------|--------------|
| `aircall-owner-sync` | Bidirectional owner assignment sync between HubSpot contacts/deals and Aircall, with rate-limited BullMQ workers and first-response tracking |
| `ebay-hubspot-sync` | eBay orders and buyer messages → HubSpot deals and conversations, multi-account (registry pattern), with eBay platform-notification verification |
| `instagram-hubspot-sync` | Instagram DMs/comments → HubSpot conversations, multi-business via config-driven registry, Meta webhook signature verification |
| `salesiq-hubspot-leads` | Zoho SalesIQ chats → HubSpot leads with full conversation transcripts |
| `deal-sms-card` | HubSpot UI extension (React) that lets sales reps send SMS from a deal card through Aircall |
| `daily-deal-snapshot` | Cron-driven daily snapshot of the sales pipeline into HubSpot custom objects for reporting |
| `deal-tags` | Automatic deal tagging/reconciliation, with a CLI for backfills |

Shared infrastructure (`src/shared/infrastructure`):

- **Queues** — BullMQ over Redis with exponential-backoff retries and per-queue rate limiters (Aircall's API is aggressively rate-limited).
- **Locks & dedupe** — Redis-backed webhook dedupe, deal-update locks, and TTL state services, so concurrent webhooks for the same entity can't race each other.
- **CLIs** (`src/cli/`) — operational tooling: owner-sync backfill, deal-tag reconciliation, snapshot dry-runs, eBay notification management.

## Shared packages

**`@halliance/api-clients`** — hand-written typed clients for every external API the platform touches (HubSpot private + public apps, Aircall REST + HTTP, eBay fulfillment/messages/notifications, Cin7, OpenAI, Zoho SalesIQ, Meta Graph). OAuth token refresh, pagination, and API-specific error shapes are handled inside the client so consuming modules stay clean.

**`@halliance/logger`** — pino-based structured logger with child-context support and error-context capture, shared by every service.

**`@halliance/prisma-db`** — Prisma schema-per-service setup with migration scripts and a baseline-init tool for adopting existing databases.

## Tech stack

| | |
|---|---|
| Language | TypeScript (strict), Node.js, ESM |
| HTTP | Fastify 5 |
| Jobs & state | BullMQ + Redis (ioredis) |
| Database | PostgreSQL via Prisma |
| Logging | pino |
| Deploy | pm2 / systemd behind nginx |

## Run locally

```bash
npm install
cp .env.example .env                                  # gateway targets
cp apps/halliance-hs-integrations/.env.example \
   apps/halliance-hs-integrations/.env                # service credentials

docker compose -f apps/halliance-hs-integrations/docker-compose.yml up -d   # Redis

npm run dev                                           # gateway on :8080
cd apps/halliance-hs-integrations && npm run dev      # integrations on :3004
```

Health check: `GET /health` on the gateway.

## Build

```bash
npm run build                                   # logger, api-clients, prisma-db, gateway
cd apps/halliance-hs-integrations && npm run build
```

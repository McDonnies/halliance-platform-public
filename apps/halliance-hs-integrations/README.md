# Halliance HS Integrations

This app hosts small HubSpot-related integrations for Halliance.

Each integration lives in its own folder under `modules/`.

Current module:

- `modules/aircall-owner-sync`
- `modules/deal-tags`
- `modules/instagram-hubspot-sync`

## Current integration

`aircall-owner-sync` syncs owner assignment between HubSpot and Aircall.

Currently implemented directions:

- HubSpot -> Aircall
- Aircall -> HubSpot

## Supported webhook endpoints

HubSpot:

```text
POST /webhook/hubspot
```

Aircall:

```text
POST /webhook/aircall/call
POST /webhook/aircall/message
```

Instagram / Meta:

```text
GET  /webhook/instagram/:businessKey/meta
POST /webhook/instagram/:businessKey/meta
GET  /api/instagram/webhook-samples
```

## HubSpot -> Aircall flow

Supported event:

- `subscriptionType = contact.propertyChange`
- `subscriptionType = deal.propertyChange`
- `propertyName = hubspot_owner_id`

High-level steps:

1. HubSpot sends a webhook when `hubspot_owner_id` changes on a contact
2. The app fetches the HubSpot contact
3. The app checks that `phone` exists
4. The app fetches the HubSpot owner and reads the owner email
5. The app searches Aircall conversations by phone through the Aircall HTTP GraphQL API
6. The app resolves the Aircall agent by email through the regular Aircall API
7. The app assigns the conversation to the new Aircall agent

For `deal.propertyChange`:

1. The app fetches the deal with associated contacts
2. The app takes the first associated contact
3. The app updates the contact `hubspot_owner_id` if needed
4. The app reuses the same contact -> Aircall owner sync flow for conversation assignment

Special case:

- `CONVERSATION_USER_ALREADY_ASSIGNED` is treated as a successful no-op

## Aircall -> HubSpot flow

Supported event:

- `resource = call`
- `event = call.assigned`

Current rules:

- if `assigned_to` is missing, the event is skipped
- if `raw_digits` is missing, the event is skipped

High-level steps:

1. Aircall sends a `call.assigned` webhook
2. The app extracts `raw_digits`
3. The phone is normalized
4. The app searches Aircall conversations by phone through the Aircall HTTP GraphQL API
5. The app reads from the conversation:
   - `externalID` for the linked HubSpot contact
   - assigned owner email
6. The app searches HubSpot users by that owner email
7. The app reads `hubspot_owner_id`
8. The app updates the HubSpot contact with the new `hubspot_owner_id`

## Deal tags flow

`deal-tags` currently handles Aircall SMS events and updates deal property flags in HubSpot.

Supported Aircall events:

- `resource = message`, `event = message.received`
- `resource = message`, `event = message.sent`

High-level steps:

1. Aircall sends an SMS webhook
2. The app normalizes `external_number`
3. The app searches HubSpot contacts by `phone`
4. The app requires exactly one matching contact
5. The app searches all deals associated with that contact
6. The app updates `unread_sms_unresolved` on every deal:
   - `1` for `message.received`
   - `0` for `message.sent`

Current rules:

- if `external_number` is empty, the event is skipped
- if the normalized phone is invalid, the event is skipped
- if no HubSpot contact is found, the event is skipped with a warning
- if multiple HubSpot contacts are found, the event is skipped with a warning
- if no deals are found for the contact, the event is skipped with a warning
- the deal is only updated when the target value actually changes

## Instagram HubSpot sync flow

`instagram-hubspot-sync` handles Instagram Direct Message webhooks from Meta and creates a HubSpot contact, deal, and note.

Supported Meta events:

- `object = instagram`, `entry[].messaging[].message`

Current rules:

- incoming Instagram Direct Messages are synced to HubSpot
- comments are not synced to HubSpot by default
- raw webhook payload capture is only for temporary debugging and should be off in production
- one open Instagram deal is reused per Instagram contact
- each incoming message creates one HubSpot note on that deal

High-level steps:

1. Meta sends a webhook to `/webhook/instagram/:businessKey/meta`
2. The app normalizes the webhook into an Instagram message event
3. The app looks up the sender profile through Meta when the webhook only includes sender ID
4. The app looks up the receiving Instagram business account through Meta
5. The app finds or creates a HubSpot contact by `instagram_source_key`
6. The app finds one open Instagram deal for that contact or creates one
7. The app creates a readable HubSpot note for the message

Stored HubSpot contact properties:

- `instagram_source_key` for deduping contacts
- `instagram_sender_id` for future reply routing
- `instagram_business_id` for business account routing
- `instagram_username` for the customer username

Raw webhook samples:

- file path defaults to `logs/instagram-webhook-samples.jsonl`
- read endpoint is `GET /api/instagram/webhook-samples`
- protect the endpoint with `META_INSTAGRAM_WEBHOOK_SAMPLES_READ_TOKEN` if it is enabled outside local development

Meta signature verification:

- keep `VERIFY_META_SIGNATURE=false` for local ngrok/debugging until the callback is verified
- set `VERIFY_META_SIGNATURE=true` in production after confirming the gateway forwards raw request bodies unchanged
- requires `META_APP_SECRET`

## Loop prevention

The integration uses two protections to reduce webhook ping-pong between HubSpot and Aircall:

- compare-before-update:
  - HubSpot -> Aircall skips assignment if the conversation is already assigned to the same email
  - Aircall -> HubSpot skips update if the contact already has the same `hubspot_owner_id`
- short-lived Redis dedupe lock:
  - keyed by `contactId + ownerId`
  - used to suppress a mirrored webhook that arrives right after the integration updates the other system

## Structure

- `src/`: app shell, shared infrastructure, routes, logger
- `modules/`: integration modules
- `modules/aircall-owner-sync`: owner sync between HubSpot and Aircall
- `modules/deal-tags`: deal property updates from Aircall SMS events
- `modules/instagram-hubspot-sync`: Instagram Direct Message sync into HubSpot contacts, deals, and notes

## Shared API clients

The app uses clients from the root workspace:

- `packages/api-clients/src/hubspot`
- `packages/api-clients/src/aircall`
- `packages/api-clients/src/aircall-http`

Two Aircall clients are used on purpose:

- regular Aircall API client
  - basic auth with `AIRCALL_API_ID` and `AIRCALL_API_TOKEN`
  - used for REST endpoints such as user lookup
- Aircall HTTP / GraphQL client
  - gets a fresh bearer token from `https://id.aircall.io/auth/v1/users/session`
  - used for conversation lookup and conversation assignment

## Environment variables

Create `.env` from `.env.example`.

```env
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

HUBSPOT_ACCESS_TOKEN=

META_APP_SECRET=
VERIFY_META_SIGNATURE=false
META_VERIFY_TOKEN=
META_PAGE_ID=
META_PAGE_ACCESS_TOKEN=
HUBSPOT_INSTAGRAM_ACCESS_TOKEN=
HUBSPOT_INSTAGRAM_CLOSED_DEAL_STAGE_IDS=

AIRCALL_API_ID=
AIRCALL_API_TOKEN=
AIRCALL_HTTP_EMAIL=
AIRCALL_HTTP_PASSWORD=

PORT=3000

LOG_LEVEL=info
LOG_TO_FILE=true
LOG_TO_CONSOLE=true

SYNC_OWNER_CONCURRENCY=1
SYNC_OWNER_LIMITER_MAX=1
SYNC_OWNER_LIMITER_DURATION_MS=1000
OWNER_SYNC_DEDUPE_TTL_MS=120000
```

## Local development

Install dependencies:

```bash
npm install
```

Start Redis:

```bash
docker compose up -d redis
```

Run the service:

```bash
npm run dev
```

Build:

```bash
npm run build
```

Run built version:

```bash
npm run start
```

## CLI

Sync all HubSpot contacts for one owner to Aircall conversations:

```bash
npm run sync-hubspot-aircall-owner:dev -- --owner-id {userId}
```

Built version:

```bash
npm run sync-hubspot-aircall-owner -- --owner-id {userId}
```

Sync all HubSpot contacts for all users in one team:

```bash
npm run sync-hubspot-aircall-owner:dev -- --team-id {teamId}
```

```bash
npm run sync-hubspot-aircall-owner -- --team-id {teamId}
```

Pass exactly one parameter:

- `--owner-id <hubspotOwnerId>`
- `--team-id <hubspotTeamId>`

CLI logs are written to:

```text
logs/sync-hubspot-aircall-owner.log
```

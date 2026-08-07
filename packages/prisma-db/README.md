# `@halliance/prisma-db`

Shared Prisma infrastructure for Halliance apps.

## Environment

Prisma commands load environment variables from:

1. repo root `.env`
2. `apps/hs-openai-sales-helper/.env`

Shell environment variables still take precedence over both files.

## Existing databases

`hs-openai-sales-helper` already has a pre-existing schema, so the first rollout on an
existing database should baseline the initial migration before running deploy:

```bash
npm run db:migrate:baseline:init
npm run db:migrate:deploy
```

Use the baseline step only once per database.

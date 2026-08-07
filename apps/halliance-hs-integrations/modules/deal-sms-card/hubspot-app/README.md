# Deal SMS HubSpot App

This HubSpot project adds a deal sidebar card for sending SMS through Aircall.

## Files

- `src/app/app-hsmeta.json`: HubSpot app metadata.
- `src/app/cards/deal-sms-card-hsmeta.json`: deal sidebar card registration.
- `src/app/cards/DealSmsCard.tsx`: card UI and backend calls.

## Setup

1. Install and authenticate the HubSpot CLI.
2. Copy `src/hsprofile.dev.example.json` to `src/hsprofile.dev.json`.
3. Fill in `accountId` and `BACKEND_BASE_URL`.
4. In `src/app/cards`, install dependencies with `hs project install-deps` or `npm install`.
5. From `hubspot-app`, run `hs project upload -p dev`.
6. From `hubspot-app`, run `hs project dev -p dev`.

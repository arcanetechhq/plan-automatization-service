# Plan automation service

HTTP service that composes, confirms, and executes confidential transfer plans against one Stellar privacy pool.

A plan is an ordered sequence of deposit and payout rows for one asset. The depositor confirms it before any pool transaction. A background job then submits each due step. Deposit steps wait for the depositor's Soroban authorization. The service account submits every other step.

## Requirements

- Node.js 20.10 or newer
- PostgreSQL

## Configure

Copy `.env.example` to `.env` and fill the values. Staging values live in `.env.staging`, which is gitignored. The process reads the environment directly.

| Variable                   | Required | Role                                                                                                                |
| -------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------- |
| `PORT`                     | no       | Listen port. Default `5196`.                                                                                        |
| `DATABASE_URL`             | yes      | Postgres connection string. Migrations run on startup.                                                              |
| `DATABASE_CERT`            | no       | PEM CA for the Postgres server. When set, the pool trusts this certificate and ignores `sslmode` on `DATABASE_URL`. |
| `SERVICE_POOL`             | yes      | Pool contract id.                                                                                                   |
| `SERVICE_ACCOUNT`          | yes      | Stellar account that submits service-owned steps.                                                                   |
| `SERVICE_SCALAR`           | yes      | Owner scalar of every plan note with a non-empty accumulator.                                                       |
| `FREE_TOKEN_FLOOR`         | yes      | Minimum free tokens assigned to every new step. Decimal string.                                                     |
| `STANDARD_INTERVAL`        | yes      | Delay assigned to every step except the initial deposit. Decimal string.                                            |
| `SOROBAN_RPC_URL`          | no       | Empty uses an in-memory pool. Set it to submit to Stellar.                                                          |
| `NETWORK_PASSPHRASE`       | no       | Default is the Stellar testnet passphrase.                                                                          |
| `SERVICE_ASSET`            | network  | Asset contract id.                                                                                                  |
| `SERVICE_APPLICATION_ID`   | network  | `association.audit_id` stamped into notes. Decimal field element, not an application UUID.                          |
| `AUDIT_PUBLIC_KEY`         | network  | 128-character lowercase hex audit public key (`X` then `Y`).                                                        |
| `KYT_REGISTRY`             | network  | KYT passage registry contract id.                                                                                   |
| `PRIVATE_ADDRESS_REGISTRY` | network  | Private-address registry contract id.                                                                               |
| `ZK_CONFIG_NONCE`          | no       | Pool ZK config nonce. Default `7`.                                                                                  |
| `ZK_ARTIFACT_BASE_URL`     | no       | Override for proving artifacts. Empty uses the URLs baked into the ZK SDK.                                          |
| `KYT_API_BASE`             | network  | KYT inspect base URL.                                                                                               |
| `KYT_INSPECT_TOKEN`        | no       | Authorization header for KYT inspect.                                                                               |
| `SERVICE_ACCOUNT_SECRET`   | network  | Secret key of `SERVICE_ACCOUNT`.                                                                                    |

Leave `SOROBAN_RPC_URL` empty to run against the in-memory pool. The network variables are required once that URL is set.

## Run

```bash
npm install
npm run build
npm start
```

`npm run typecheck` checks the project without emitting files.

On startup the service applies its SQL migrations, then listens on `PORT`. A job polls every two seconds and submits due steps.

## HTTP API

Interactive OpenAPI docs: `http://127.0.0.1:5196/swagger`

OpenAPI document: `http://127.0.0.1:5196/swagger-json`

Liveness: `GET /health` returns `{ "ok": true }`.

| Method | Path                                | Purpose                                                                         |
| ------ | ----------------------------------- | ------------------------------------------------------------------------------- |
| `POST` | `/plans/drafts`                     | Compose a draft from recipient accounts and amounts.                            |
| `POST` | `/plans/drafts/free-tokens`         | Change free tokens on one step.                                                 |
| `POST` | `/plans/drafts/deposits`            | Insert a deposit row.                                                           |
| `POST` | `/plans/drafts/deposit-moves`       | Move amount between deposit rows.                                               |
| `POST` | `/plans/drafts/fee-coverage`        | Raise free tokens so the current fee quotes fit.                                |
| `POST` | `/plans/drafts/intervals`           | Replace one step interval.                                                      |
| `POST` | `/plans/drafts/initial-signing`     | Start the initial deposit proof. `202` `{ "id", "status": "pending" }`.         |
| `POST` | `/plans`                            | Confirm a plan with the signed initial deposit. Returns `{ "id": "a943ad55bf173ad96cb22ff1d64dea68a389ad4ee567e6ed95c0856122aa95f4" }`. |
| `GET`  | `/plans/signing-jobs/:jobId`        | Poll a proof job: `pending`, `empty`, `failed`, or `ready` with the invocation. |
| `GET`  | `/plans/:id`                        | Read a confirmed plan.                                                          |
| `POST` | `/plans/:id/deposit-signing`        | Start the next due deposit proof. `202` `{ "id", "status": "pending" }`.        |
| `POST` | `/plans/:id/deposit-authorizations` | Store a signed deposit authorization. `204`.                                    |
| `POST` | `/plans/:id/next-step`              | Submit the next due step. `204`.                                                |
| `GET`  | `/plans/:id/presence`               | Report which pinned notes are in the pool.                                      |
| `POST` | `/plans/reset`                      | Delete stored plans and rotate the note-derivation salt.                        |
| `POST` | `/plans/faucet`                     | Fund a testnet account through Friendbot.                                       |

Amounts in request bodies are decimal strings. Plan documents in responses use the same encoding. Failed requests return `text/plain`. A missing plan is `404`. Other plan errors are `400`.

New Confirms return a Plan ID derived from the initial deposit. A Plan stored under an older sequential id such as `plan-1` remains readable.

## Packages

Plan documents come from `@arcanetech/privacy-sdk-automatization-plan`. Composition, confirmation, and submission come from `@arcanetech/privacy-sdk-automatization-service`. This service keeps Postgres persistence, the Stellar registry hook, and the HTTP API. Direct `@stellar/stellar-sdk` stays on 16 because private-address registration uses that SDK's XDR API. The automation service dependency carries its own Stellar SDK 17 for pool transactions.

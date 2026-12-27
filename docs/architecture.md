# Architecture

Technical deep-dive into Klui Todo's design and internals.

## Week View Model

Every task belongs to a specific day — there is no undated backlog. The interface presents a 7-column calendar on desktop and a vertical scroll on mobile.

- Tasks are ordered within each day using **lexoranks** (fractional indexing) for efficient reordering without rewriting entire collections.
- Drag & drop is powered by `@dnd-kit` with optimistic updates: the cache is committed synchronously before `cancelQueries`, so cards never snap back.
- ASCII rank comparison (`a < b ? -1 : a > b ? 1 : 0`) is used instead of `localeCompare` for deterministic ordering.

## Recurrence

Recurring tasks support four frequencies: **daily**, **weekdays**, **weekly**, and **monthly**. When a recurring task is completed, the next occurrence is spawned automatically. The recurrence logic lives in `src/services/recurrence.ts`.

## Real-Time Sync (SSE)

Changes are pushed to connected clients via **Server-Sent Events** backed by PostgreSQL `LISTEN/NOTIFY` — no Redis required.

- A dedicated PostgreSQL connection subscribes to a per-user channel.
- Payloads are compacted when `Buffer.byteLength(payload, 'utf8') > 6000` to stay under PostgreSQL's 8,000-byte `NOTIFY` limit.
- Open SSE streams are revoked immediately when a user is removed from a resource.
- The client hook `src/hooks/use-todo-events.ts` invalidates TanStack Query caches on incoming events.

## Delegation Webhook (OpenBot)

Klui Todo can delegate a task to an external AI agent via a signed webhook.

### Flow

1. The user picks an agent and optional instructions from the UI.
2. The server generates a **one-time bearer token** and sends the task details plus a callback URL to the agent's webhook.
3. The agent reports progress back via `POST /api/v1/tasks/:id/delegate/callback` with the bearer token.
4. On `done`, the task is auto-completed (spawning the next recurrence if applicable).

### Security

- Agent configs (webhook URL + signing secret) are encrypted at rest with **AES-256-GCM** using `DELEGATE_ENCRYPTION_KEY`.
- The signing secret never leaves the server and is never returned by the API.
- Callback tokens are stored as **SHA-256 hashes** and cleared on terminal states.
- An SSRF guard blocks webhook URLs targeting private/RFC1918 IPs unless `ALLOW_PRIVATE_WEBHOOKS=true`.

### Status Lifecycle

`Queued` → `Running` → `Done` / `Failed`. Only a `failed` delegation can be retried.

## REST API

All endpoints are under `/api/v1` and require authentication (session cookie or `Authorization: Bearer <api_key>`).

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/v1/tasks?from=YYYY-MM-DD&to=YYYY-MM-DD` | List tasks in a date range |
| `POST` | `/api/v1/tasks` | Create a task |
| `GET` | `/api/v1/tasks/:id` | Get a single task |
| `PATCH` | `/api/v1/tasks/:id` | Update title, notes, recurrence, or completion |
| `DELETE` | `/api/v1/tasks/:id` | Delete a task |
| `PATCH` | `/api/v1/tasks/:id/move` | Move a task to a new date and/or position |
| `POST` | `/api/v1/tasks/:id/delegate` | Delegate a task to an agent (`{ agentId, instructions? }`) |
| `POST` | `/api/v1/tasks/:id/delegate/callback` | Agent status callback (Bearer callback token) |
| `GET` | `/api/v1/delegate/providers` | List available delegate providers |
| `GET` | `/api/v1/delegate/agents` | List delegate agents (session only) |
| `POST` | `/api/v1/delegate/agents` | Create a delegate agent (session only) |
| `PATCH` | `/api/v1/delegate/agents/:id` | Update a delegate agent (session only) |
| `DELETE` | `/api/v1/delegate/agents/:id` | Delete a delegate agent (session only) |
| `POST` | `/api/v1/delegate/agents/:id/test` | Send a test ping to an agent (session only) |
| `GET` | `/api/v1/events` | SSE stream for real-time updates |

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `←` | Previous week |
| `→` | Next week |
| `t` | Jump to today |
| `Escape` | Close modal / cancel drag |

Shortcuts are ignored when focus is inside an input, textarea, or select.

## Stack

TanStack Start · React 19 · Tailwind CSS v4 · PostgreSQL 17 · Drizzle ORM · Better Auth · MCP Server (`@modelcontextprotocol/sdk`) · SSE (PostgreSQL `LISTEN/NOTIFY`) · `@dnd-kit` · `react-markdown` · Vitest

<div align="center">

[![Klui Todo](./docs/banner.png)](https://todo.klui.fr)

</div>

# Klui Todo

Open-source, self-hosted personal todo app with a calm monochrome week view, real-time sync, and a native MCP server for AI agents. Part of the [Klui](https://klui.fr) ecosystem.

Français : voir [LISEZMOI.md](./LISEZMOI.md).

## Features

- **Week view** — 7-column calendar (desktop) or vertical scroll (mobile). Every task belongs to a day; no undated backlog.
- **Drag & drop** — reorder tasks within a day or drag across days (desktop). Tactile, optimistic, no snap-back.
- **Recurring tasks** — daily, weekdays, weekly, monthly. Completing a recurring task spawns the next occurrence automatically.
- **Markdown notes** — safe `react-markdown` preview (no raw HTML) on every task.
- **Real-time sync** — Server-Sent Events push changes from MCP agents or other tabs instantly.
- **MCP server** — native Model Context Protocol server at `/api/mcp`. AI agents create, complete, move, and delete tasks under your identity.
- **API keys** — create named `klui_...` keys from Settings for agent access.
- **Delegate (OpenBot)** — delegate a task to an external AI agent via a signed webhook. The agent reports progress back through an authenticated callback that auto-completes the task.
- **Monochrome design** — dark mode default, light mode toggle. No accent colors, no gradients. System font stack.
- **Self-hosted** — single Docker container + PostgreSQL. No external services required.

## Quick Start

### Docker Compose (recommended)

```bash
# Generate a strong secret
openssl rand -hex 32

# Set it in your environment or .env file
export BETTER_AUTH_SECRET=<your-generated-secret>

docker compose up -d
```

Open [http://localhost:3003](http://localhost:3003). The first account you create becomes the Server Admin.

### Development

```bash
npm install
cp .env.example .env
# Edit .env — set DATABASE_URL and BETTER_AUTH_SECRET
npm run db:migrate
npm run dev
```

Open [http://localhost:3003](http://localhost:3003).

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://postgres:postgres@localhost:5432/klui_todo` | PostgreSQL connection string |
| `BETTER_AUTH_SECRET` | dev-only | Session signing secret. **Required** in production (32+ chars). Generate with `openssl rand -hex 32` |
| `BETTER_AUTH_URL` | `http://localhost:3003` | Public URL of the app (used for auth callbacks) |
| `ALLOW_SIGNUP` | `true` | Set to `false` to disable new signups once at least one user exists |
| `DELEGATE_ENCRYPTION_KEY` | `BETTER_AUTH_SECRET` | AES-256-GCM key for encrypting delegate agent configs at rest. Generate with `openssl rand -hex 32` |
| `ALLOW_PRIVATE_WEBHOOKS` | `false` | Set to `true` to allow delegate webhook URLs targeting private/RFC1918 IPs (SSRF guard) |
| `PORT` | `3003` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `NODE_ENV` | `development` | Set to `production` for deployment |

## MCP Integration

Klui Todo ships a native MCP server at `/api/mcp` (stateless Streamable HTTP). AI agents authenticate with a `klui_...` API key created from **Settings → API Keys**.

### Available tools

| Tool | Description |
| --- | --- |
| `get_today` | Get today's date and all tasks scheduled for that day |
| `list_tasks` | List tasks within a date range, optionally filtered by completion |
| `create_task` | Create a task scheduled for a specific date |
| `update_task` | Update a task's title, notes, or recurrence rule |
| `complete_task` | Mark a task as completed or uncompleted (spawns next recurrence) |
| `move_task` | Move a task to a different date and/or position |
| `delete_task` | Permanently delete a task |

### Client configuration

Add this to your MCP client config (e.g. Claude Code, Cursor, Windsurf):

```json
{
  "mcpServers": {
    "klui-todo": {
      "url": "https://todo.example.com/api/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_API_KEY>"
      }
    }
  }
}
```

Replace `<YOUR_API_KEY>` with the key created from Settings. The key is shown once at creation — store it securely.

Tasks created via MCP display a subtle `MCP` badge in the UI and appear in real time via SSE.

## Delegate (OpenBot)

Klui Todo can delegate a task to an external AI agent (e.g. an [OpenBot](https://openbot.run) routine) via a signed webhook. The agent receives the task details plus a callback URL, and reports progress back — when it marks the task `done`, Klui Todo auto-completes it (spawning the next recurrence if applicable).

### Setup

1. Open **Settings → Delegate** and click **Add agent**.
2. Pick the **OpenBot** provider, give the agent a name (e.g. `Verso`), and paste its **webhook URL** and **signing secret**.
3. Click **Test** to verify the webhook — a successful ping shows `Connected (<latency> ms)`.

Agent configs are encrypted at rest with AES-256-GCM. The signing secret never leaves the server and is never returned by the API.

### Delegating a task

- **Desktop:** hover a task card and click the **Send** icon, pick an agent, add optional instructions, and click **Delegate**.
- **Mobile:** open the task's `⋮` menu and choose **Delegate to…**.
- **Detail drawer:** open a task and use the **Delegation** section.

A delegated task shows a status badge (`Queued` → `Running` → `Done` / `Failed`). Only a `failed` delegation can be retried (from the detail drawer).

### Signed callbacks

When dispatching, Klui Todo generates a one-time bearer token and sends it to the agent with the callback URL `POST /api/v1/tasks/:id/delegate/callback`. The agent reports status with:

```bash
curl -X POST https://todo.example.com/api/v1/tasks/<TASK_ID>/delegate/callback \
  -H "Authorization: Bearer <CALLBACK_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"status": "done", "summary": "Optional markdown summary"}'
```

`status` is `running`, `done`, or `failed`. On `done` the task is auto-completed. The token is stored as a SHA-256 hash and cleared on terminal states.

### Environment

| Variable | Default | Description |
| --- | --- | --- |
| `DELEGATE_ENCRYPTION_KEY` | `BETTER_AUTH_SECRET` | AES-256-GCM key for agent configs. Generate with `openssl rand -hex 32` |
| `ALLOW_PRIVATE_WEBHOOKS` | `false` | Allow webhook URLs targeting private/RFC1918 IPs (disables the SSRF guard) |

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

## License

MIT — see [LICENSE](./LICENSE).

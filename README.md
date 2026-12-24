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
| `WINKFOLD_STYLE` | `stamps` | Avatar style pack: `all`, `doodles`, `blocks`, `profiles`, `bloom`, `stamps`, `pixels`, `blots` |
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

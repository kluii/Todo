# MCP Server

Klui Todo ships a native **Model Context Protocol** server at `/api/mcp` (stateless Streamable HTTP). AI agents authenticate with a `klui_...` API key created from **Settings → API Keys**.

## Authentication

Agents act under the owner's identity. Create a named API key from **Settings → API Keys** — the key is shown once at creation, so store it securely.

- API keys are prefixed `klui_...`.
- Key management endpoints (`/api/keys`) require a session cookie — Bearer keys receive HTTP 403, so an agent cannot mint or revoke keys.
- If a `Bearer` header is present and invalid, the request is rejected immediately (401) — the server never falls back to a browser session cookie.

## Available Tools

| Tool | Description |
| --- | --- |
| `get_today` | Get today's date and all tasks scheduled for that day |
| `list_tasks` | List tasks within a date range, optionally filtered by completion |
| `create_task` | Create a task scheduled for a specific date |
| `update_task` | Update a task's title, notes, or recurrence rule |
| `complete_task` | Mark a task as completed or uncompleted (spawns next recurrence) |
| `move_task` | Move a task to a different date and/or position |
| `delete_task` | Permanently delete a task |

## Client Configuration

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

Replace `<YOUR_API_KEY>` with the key created from Settings.

## Implementation Notes

- Uses `WebStandardStreamableHTTPServerTransport` in stateless mode.
- The MCP server/transport is never closed inside a synchronous `finally` block before the response stream drains — `server.close()` is deferred until the response body stream finishes or `request.signal` aborts.
- Every tool handler is wrapped in `safeToolHandler` so `ServiceError` messages surface cleanly while unexpected internal errors are logged server-side and masked as `Internal server error`.
- Tasks created via MCP display a subtle `MCP` badge in the UI and appear in real time via SSE.

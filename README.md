<div align="center">

[![Klui Todo](./docs/banner.png)](https://todo.klui.fr)

### Self-hosted personal todo & weekly agenda with a native MCP server.

**Plan your week without clutter, and let your AI agents manage tasks under your identity.**

[English](./README.md) · [Français](./LISEZMOI.md)

<img src="https://img.shields.io/badge/License-MIT-blue" alt="MIT License" />
<img src="https://img.shields.io/badge/TanStack-Start-FF4154?logo=tanstack&logoColor=white" alt="TanStack Start" />
<img src="https://img.shields.io/badge/PostgreSQL-17-336791?logo=postgresql&logoColor=white" alt="PostgreSQL" />
<img src="https://img.shields.io/badge/MCP-Native-6B46C1" alt="MCP Native" />
<img src="https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white" alt="Docker" />

</div>

## Overview

Klui Todo is an open-source, self-hosted personal todo app with a calm monochrome week view, real-time sync, and a native MCP server for AI agents. Part of the [Klui](https://klui.fr) ecosystem.

## Key Features

- **Week view** — every task belongs to a day; no undated backlog.
- **Recurring tasks** — daily, weekdays, weekly, monthly with auto-spawn.
- **Real-time sync** — Server-Sent Events push changes instantly.
- **MCP server** — native Model Context Protocol at `/api/mcp` for AI agents.
- **Delegate** — send tasks to external AI agents via signed webhooks.

## Quick Start

```bash
openssl rand -hex 32          # generate a secret
export BETTER_AUTH_SECRET=<your-secret>
docker compose up -d
```

Open [http://localhost:3003](http://localhost:3003). The first account becomes the Server Admin.

## Documentation

| Guide | Description |
| --- | --- |
| [Setup](./docs/setup.md) | Installation, env vars, Docker, OIDC/auth |
| [Architecture](./docs/architecture.md) | Week view, recurrence, SSE, delegation, REST API |
| [MCP Server](./docs/mcp.md) | Endpoint, API keys, tools, client config |
| [Credits](./docs/credits.md) | Open-source libraries and tools |

## License

MIT — see [LICENSE](./LICENSE).

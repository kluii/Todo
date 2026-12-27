# Setup Guide

Complete installation and configuration reference for Klui Todo.

## Docker Compose (Recommended)

```bash
# Generate a strong secret
openssl rand -hex 32

# Set it in your environment or .env file
export BETTER_AUTH_SECRET=<your-generated-secret>

docker compose up -d
```

Open [http://localhost:3003](http://localhost:3003). The first account you create becomes the Server Admin.

The stack is a single app container plus `postgres:17-alpine`. No external services required.

## Development

```bash
npm install
cp .env.example .env
# Edit .env — set DATABASE_URL and BETTER_AUTH_SECRET
npm run db:migrate
npm run dev
```

Open [http://localhost:3003](http://localhost:3003).

## Environment Variables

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

## OIDC / Klui Auth SSO (Optional)

When all three of the following variables are set, Klui Auth SSO is enabled and the local email/password login is replaced by "Continuer avec Klui":

| Variable | Description |
| --- | --- |
| `KLUI_AUTH_ISSUER` | OIDC issuer URL (e.g. `https://auth.klui.fr`) |
| `KLUI_AUTH_CLIENT_ID` | OAuth client ID registered with the issuer |
| `KLUI_AUTH_CLIENT_SECRET` | OAuth client secret |

Leave all three empty to use standalone email/password auth.

## Authentication & Security

- **First user becomes Server Admin.** Concurrent signups on an empty database are serialized with an in-process mutex and a PostgreSQL advisory lock, so two admins can never be promoted at once.
- **Strong password policy:** minimum 10 characters, 1 uppercase, 1 lowercase, 1 digit, 1 symbol — enforced server-side on sign-up, password change, and reset.
- **Fail-closed secret in production:** the server refuses to start when `NODE_ENV=production` and `BETTER_AUTH_SECRET` is missing, shorter than 32 characters, or matches a known placeholder.
- **`ALLOW_SIGNUP=false`** rejects new signups with HTTP 403 once at least one user exists. The first admin can always bootstrap.

## Production Deployment

The app ships as a multi-stage Docker image (`node:22-alpine`). TanStack Start emits a fetch handler, so `scripts/serve.mjs` provides the HTTP listener with:

- Static asset serving from `dist/client/` with path-traversal protection
- `X-Forwarded-Proto` support behind TLS reverse proxies (e.g. Pangolin)
- Multiple `Set-Cookie` header preservation
- Idempotent SQL migrations from `drizzle/` on boot via `scripts/migrate.mjs`

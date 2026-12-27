<div align="center">

[![Klui Todo](./docs/banner.png)](https://todo.klui.fr)

### Application de tâches personnelle auto-hébergée avec agenda hebdomadaire et serveur MCP natif.

**Planifiez votre semaine sans clutter, et laissez vos agents IA gérer les tâches sous votre identité.**

[English](./README.md) · [Français](./LISEZMOI.md)

<img src="https://img.shields.io/badge/License-MIT-blue" alt="Licence MIT" />
<img src="https://img.shields.io/badge/TanStack-Start-FF4154?logo=tanstack&logoColor=white" alt="TanStack Start" />
<img src="https://img.shields.io/badge/PostgreSQL-17-336791?logo=postgresql&logoColor=white" alt="PostgreSQL" />
<img src="https://img.shields.io/badge/MCP-Native-6B46C1" alt="MCP Natif" />
<img src="https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white" alt="Docker" />

</div>

## Aperçu

Klui Todo est une application de liste de tâches personnelle, open-source et auto-hébergée, avec une vue semaine monochrome et apaisante, une synchronisation en temps réel, et un serveur MCP natif pour les agents IA. Partie de l'écosystème [Klui](https://klui.fr).

## Fonctionnalités clés

- **Vue semaine** — chaque tâche appartient à un jour ; pas de backlog sans date.
- **Tâches récurrentes** — quotidienne, jours ouvrés, hebdomadaire, mensuelle avec création automatique.
- **Synchronisation temps réel** — les Server-Sent Events poussent les changements instantanément.
- **Serveur MCP** — Model Context Protocol natif sur `/api/mcp` pour les agents IA.
- **Délégation** — envoyez des tâches à des agents IA externes via des webhooks signés.

## Démarrage rapide

```bash
openssl rand -hex 32          # générer un secret
export BETTER_AUTH_SECRET=<votre-secret>
docker compose up -d
```

Ouvrez [http://localhost:3003](http://localhost:3003). Le premier compte créé devient l'administrateur du serveur.

## Documentation

| Guide | Description |
| --- | --- |
| [Installation](./docs/setup.md) | Installation, variables d'environnement, Docker, OIDC/auth |
| [Architecture](./docs/architecture.md) | Vue semaine, récurrence, SSE, délégation, API REST |
| [Serveur MCP](./docs/mcp.md) | Endpoint, clés API, outils, configuration client |
| [Crédits](./docs/credits.md) | Bibliothèques et outils open-source |

## Licence

MIT — voir [LICENSE](./LICENSE).

<div align="center">

[![Klui Todo](./docs/banner.png)](https://todo.klui.fr)

</div>

# Klui Todo

Application de liste de tâches personnelle, open-source et auto-hébergée, avec une vue semaine monochrome et apaisante, une synchronisation en temps réel, et un serveur MCP natif pour les agents IA. Partie de l'écosystème [Klui](https://klui.fr).

English: see [README.md](./README.md).

## Fonctionnalités

- **Vue semaine** — calendrier 7 colonnes (ordinateur) ou défilement vertical (mobile). Chaque tâche appartient à un jour ; pas de backlog sans date.
- **Glisser-déposer** — réorganiser les tâches dans un jour ou les déplacer d'un jour à l'autre (ordinateur). Tactile, optimiste, sans retour élastique.
- **Tâches récurrentes** — quotidienne, jours ouvrés, hebdomadaire, mensuelle. Terminer une tâche récurrente crée automatiquement la prochaine occurrence.
- **Notes Markdown** — aperçu `react-markdown` sécurisé (sans HTML brut) sur chaque tâche.
- **Synchronisation temps réel** — les Server-Sent Events poussent les changements des agents MCP ou des autres onglets instantanément.
- **Serveur MCP** — serveur Model Context Protocol natif sur `/api/mcp`. Les agents IA créent, terminent, déplacent et suppriment des tâches sous votre identité.
- **Clés API** — créez des clés nommées `klui_...` depuis Paramètres pour l’accès des agents.
- **Délégation (OpenBot)** — déléguez une tâche à un agent IA externe via un webhook signé. L’agent rapporte sa progression via un callback authentifié qui termine automatiquement la tâche.
- **Design monochrome** — mode sombre par défaut, bascule mode clair. Pas de couleurs d'accent, pas de dégradés. Pile de polices système.
- **Auto-hébergé** — un seul conteneur Docker + PostgreSQL. Aucun service externe requis.

## Démarrage rapide

### Docker Compose (recommandé)

```bash
# Générer un secret fort
openssl rand -hex 32

# Le définir dans votre environnement ou fichier .env
export BETTER_AUTH_SECRET=<votre-secret-généré>

docker compose up -d
```

Ouvrez [http://localhost:3003](http://localhost:3003). Le premier compte créé devient l'administrateur du serveur.

### Développement

```bash
npm install
cp .env.example .env
# Éditer .env — définir DATABASE_URL et BETTER_AUTH_SECRET
npm run db:migrate
npm run dev
```

Ouvrez [http://localhost:3003](http://localhost:3003).

## Configuration

| Variable | Défaut | Description |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://postgres:postgres@localhost:5432/klui_todo` | Chaîne de connexion PostgreSQL |
| `BETTER_AUTH_SECRET` | dev-only | Secret de signature de session. **Requis** en production (32+ caractères). Générer avec `openssl rand -hex 32` |
| `BETTER_AUTH_URL` | `http://localhost:3003` | URL publique de l'application (pour les callbacks d'auth) |
| `ALLOW_SIGNUP` | `true` | Mettre à `false` pour désactiver les inscriptions après la création du premier utilisateur |
| `DELEGATE_ENCRYPTION_KEY` | `BETTER_AUTH_SECRET` | Clé AES-256-GCM pour chiffrer les configurations des agents délégués. Générer avec `openssl rand -hex 32` |
| `ALLOW_PRIVATE_WEBHOOKS` | `false` | Mettre à `true` pour autoriser les URL de webhook vers des IP privées/RFC1918 (garde-fou SSRF) |
| `PORT` | `3003` | Port HTTP |
| `HOST` | `0.0.0.0` | Adresse d'écoute |
| `NODE_ENV` | `development` | Mettre à `production` pour le déploiement |

## Intégration MCP

Klui Todo embarque un serveur MCP natif sur `/api/mcp` (HTTP Streamable sans état). Les agents IA s'authentifient avec une clé API `klui_...` créée depuis **Paramètres → Clés API**.

### Outils disponibles

| Outil | Description |
| --- | --- |
| `get_today` | Obtenir la date du jour et toutes les tâches planifiées ce jour |
| `list_tasks` | Lister les tâches dans une plage de dates, avec filtre optionnel par statut |
| `create_task` | Créer une tâche planifiée pour une date précise |
| `update_task` | Modifier le titre, les notes ou la récurrence d'une tâche |
| `complete_task` | Marquer une tâche comme terminée ou non (crée la prochaine récurrence) |
| `move_task` | Déplacer une tâche vers une autre date et/ou position |
| `delete_task` | Supprimer définitivement une tâche |

### Configuration client

Ajoutez ceci à la configuration de votre client MCP (ex. Claude Code, Cursor, Windsurf) :

```json
{
  "mcpServers": {
    "klui-todo": {
      "url": "https://todo.example.com/api/mcp",
      "headers": {
        "Authorization": "Bearer <VOTRE_CLE_API>"
      }
    }
  }
}
```

Remplacez `<VOTRE_CLE_API>` par la clé créée depuis les Paramètres. La clé n'est affichée qu'une seule fois à la création — conservez-la en sécurité.

Les tâches créées via MCP affichent un discret badge `MCP` dans l’interface et apparaissent en temps réel via SSE.

## Délégation (OpenBot)

Klui Todo peut déléguer une tâche à un agent IA externe (ex. une routine [OpenBot](https://openbot.run)) via un webhook signé. L’agent reçoit les détails de la tâche ainsi qu’une URL de callback, et rapporte sa progression — lorsqu’il marque la tâche `done`, Klui Todo la termine automatiquement (en créant la prochaine récurrence le cas échéant).

### Configuration

1. Ouvrez **Paramètres → Delegate** et cliquez sur **Add agent**.
2. Choisissez le fournisseur **OpenBot**, donnez un nom à l’agent (ex. `Verso`), et collez son **URL de webhook** et son **secret de signature**.
3. Cliquez sur **Test** pour vérifier le webhook — un ping réussi affiche `Connected (<latence> ms)`.

Les configurations des agents sont chiffrées au repos avec AES-256-GCM. Le secret de signature ne quitte jamais le serveur et n’est jamais renvoyé par l’API.

### Déléguer une tâche

- **Ordinateur :** survolez une carte de tâche et cliquez sur l’icône **Send**, choisissez un agent, ajoutez des instructions optionnelles, puis cliquez sur **Delegate**.
- **Mobile :** ouvrez le menu `⋮` de la tâche et choisissez **Delegate to…**.
- **Panneau de détail :** ouvrez une tâche et utilisez la section **Delegation**.

Une tâche déléguée affiche un badge de statut (`Queued` → `Running` → `Done` / `Failed`). Seule une délégation `failed` peut être relancée (depuis le panneau de détail).

### Callbacks signés

Lors de l’envoi, Klui Todo génère un jeton bearer à usage unique et l’envoie à l’agent avec l’URL de callback `POST /api/v1/tasks/:id/delegate/callback`. L’agent rapporte son statut avec :

```bash
curl -X POST https://todo.example.com/api/v1/tasks/<TASK_ID>/delegate/callback \
  -H "Authorization: Bearer <CALLBACK_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"status": "done", "summary": "Résumé markdown optionnel"}'
```

`status` vaut `running`, `done` ou `failed`. Sur `done`, la tâche est terminée automatiquement. Le jeton est stocké sous forme de hash SHA-256 et effacé aux états terminaux.

### Environnement

| Variable | Défaut | Description |
| --- | --- | --- |
| `DELEGATE_ENCRYPTION_KEY` | `BETTER_AUTH_SECRET` | Clé AES-256-GCM pour les configurations d’agents. Générer avec `openssl rand -hex 32` |
| `ALLOW_PRIVATE_WEBHOOKS` | `false` | Autoriser les URL de webhook vers des IP privées/RFC1918 (désactive le garde-fou SSRF) |

## API REST

Tous les endpoints sont sous `/api/v1` et nécessitent une authentification (cookie de session ou `Authorization: Bearer <api_key>`).

| Méthode | Chemin | Description |
| --- | --- | --- |
| `GET` | `/api/v1/tasks?from=AAAA-MM-JJ&to=AAAA-MM-JJ` | Lister les tâches dans une plage de dates |
| `POST` | `/api/v1/tasks` | Créer une tâche |
| `GET` | `/api/v1/tasks/:id` | Obtenir une tâche |
| `PATCH` | `/api/v1/tasks/:id` | Modifier titre, notes, récurrence ou statut |
| `DELETE` | `/api/v1/tasks/:id` | Supprimer une tâche |
| `PATCH` | `/api/v1/tasks/:id/move` | Déplacer une tâche vers une nouvelle date et/ou position |
| `POST` | `/api/v1/tasks/:id/delegate` | Déléguer une tâche à un agent (`{ agentId, instructions? }`) |
| `POST` | `/api/v1/tasks/:id/delegate/callback` | Callback de statut de l’agent (jeton Bearer) |
| `GET` | `/api/v1/delegate/providers` | Lister les fournisseurs de délégation disponibles |
| `GET` | `/api/v1/delegate/agents` | Lister les agents délégués (session uniquement) |
| `POST` | `/api/v1/delegate/agents` | Créer un agent délégué (session uniquement) |
| `PATCH` | `/api/v1/delegate/agents/:id` | Modifier un agent délégué (session uniquement) |
| `DELETE` | `/api/v1/delegate/agents/:id` | Supprimer un agent délégué (session uniquement) |
| `POST` | `/api/v1/delegate/agents/:id/test` | Envoyer un ping de test à un agent (session uniquement) |
| `GET` | `/api/v1/events` | Flux SSE pour les mises à jour en temps réel |

## Raccourcis clavier

| Touche | Action |
| --- | --- |
| `←` | Semaine précédente |
| `→` | Semaine suivante |
| `t` | Aller à aujourd'hui |
| `Escape` | Fermer la modale / annuler le glisser |

Les raccourcis sont ignorés lorsque le focus est dans un champ de saisie, une zone de texte ou une liste déroulante.

## Stack technique

TanStack Start · React 19 · Tailwind CSS v4 · PostgreSQL 17 · Drizzle ORM · Better Auth · Serveur MCP (`@modelcontextprotocol/sdk`) · SSE (PostgreSQL `LISTEN/NOTIFY`) · `@dnd-kit` · `react-markdown` · Vitest

## Licence

MIT — voir [LICENSE](./LICENSE).

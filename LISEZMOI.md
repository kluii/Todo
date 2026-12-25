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
- **Clés API** — créez des clés nommées `klui_...` depuis Paramètres pour l'accès des agents.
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
| `WINKFOLD_STYLE` | `stamps` | Pack de style d'avatar : `all`, `doodles`, `blocks`, `profiles`, `bloom`, `stamps`, `pixels`, `blots` |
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

Les tâches créées via MCP affichent un discret badge `MCP` dans l'interface et apparaissent en temps réel via SSE.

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

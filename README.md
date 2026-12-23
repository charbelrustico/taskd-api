# taskd-api

Backend NestJS de TaskD. Architecture modulaire : les domaines métier vivent dans `src/modules/`, le code transverse dans `src/common/`.

## Prérequis

- Node.js 22+
- pnpm 11.25+ (`corepack enable`)
- Docker (PostgreSQL + MinIO pour le dev local / tests e2e)

## Installation

```bash
pnpm install
```

Variables attendues (voir `.env.example`, ne jamais committer de `.env`) :

- App/DB : `DATABASE_URL`, `JWT_SECRET`, `PORT` (défaut `3001`), `NODE_ENV`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`
- Stockage fichiers (MinIO/S3 compatible) : `STORAGE_ENDPOINT` (ex. `http://localhost:9000`), `STORAGE_REGION`, `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_PUBLIC_URL` (optionnel)

## Lancement local (Docker)

```bash
docker compose up -d
```

`docker-compose.yml` démarre :
- **Postgres** (`taskd-postgres`, port `POSTGRES_PORT`, défaut `5432`) avec volume `postgres-data`.
- **MinIO** (`taskd-minio`, API `9000`, console `9001`) avec volume `storage-data` (image `bitnamilegacy/minio:latest`, chemin de données `/bitnami/minio/data`).

Console MinIO : http://localhost:9001 (identifiants par défaut `minioadmin` / `minioadmin`). Le bucket (`STORAGE_BUCKET`, défaut `taskd`) est créé automatiquement au premier upload.

## Commandes

```bash
pnpm build
pnpm typecheck
pnpm lint:ci
pnpm test
pnpm test:e2e
pnpm start:dev
```

## Migrations & données de test

- Migrations canoniques : `migrations/001` → `005` (schéma), vérifiables sur base vierge avec `migrations/verify/verify_schema.sql`.
- `migrations/006_seed_test_data.sql` : **seed local uniquement** (idempotent, `ON CONFLICT DO NOTHING`). Ne pas appliquer en production.
- Runner : `node migrations/migrate.mjs` (lit `DATABASE_URL`, rejoue `migrations/[0-9]*.sql` dans l'ordre ; `migrations/verify/` est ignoré).

```bash
# appliquer les migrations (+ seed 006 en local)
node migrations/migrate.mjs
```

### Comptes de test (seed 006)

Mot de passe commun : `Motdepasse2026`

| Email | Rôle | Données |
|---|---|---|
| `delegator@test.taskd` | `delegator` | 3 offres (dont 1 brouillon), 4 tâches (dont 1 brouillon), 1 quiz |
| `collaborator@test.taskd` | `collaborator` | CV complet (expériences + compétences), 3 profils métier, candidatures |
| `both@test.taskd` | `both` | 2 offres / 2 tâches publiées + quiz, CV, 2 profils, candidatures |
| `demo@test.taskd` | `both` | 1 offre / 1 tâche publiée + quiz, CV, 2 profils, candidatures (compte démo complet) |

Le seed crée aussi des compétences, quiz/questions/options et candidatures de test. Les fichiers (`offer.files`) ne sont pas seedés (les objets MinIO n'existent pas) ; le bucket est créé au premier upload réel.

## Authentification

`POST /api/v1/auth/register` attend :

```json
{
  "lastName": "Houngbo",
  "firstName": "Aïcha Marie",
  "phoneNumber": "+2290197123456",
  "email": "aicha.houngbo@example.com",
  "profession": "Développeuse front-end",
  "password": "Motdepasse2026",
  "acceptCgu": true,
  "role": "collaborator"
}
```

`role` accepte `delegator`, `collaborator` ou `both`. `username` reste `NULL`. Les réponses `/auth/register`, `/auth/login` et `/auth/me` exposent `user.role`. Une session est ouverte par une tentative réussie (`login_attempts` → `sessions`) et expire après 7 jours d'inactivité ; les échecs de connexion des comptes existants sont enregistrés sans session.

## Stockage de fichiers (MinIO / S3)

- Service : `src/modules/offer/files/storage.service.ts` (SDK S3 compatible, MinIO en local) + `files.service.ts` / `files.controller.ts`.
- Endpoints (session requise) : `POST /api/v1/tasks/:id/files` (multipart, champ `file`), `GET /api/v1/tasks/:id/files`, `GET /api/v1/files/:id` (stream), `DELETE /api/v1/files/:id`.
- Validations : extensions `jpg`, `jpeg`, `png`, `pdf`, `docx`, `ppt`, `pptx` ; taille max 30 Mo.
- La clé objet (`tasks/<taskId>/<uuid>.<ext>`) est stockée dans `offer.files.path` ; le binaire est dans MinIO (pas en base). Seul le délégateur propriétaire de la tâche gère ses fichiers.

### Déploiement serveur (MinIO)

`deploy/compose.yml` déclare le service `minio` (profil `storage`, image `bitnamilegacy/minio:latest`, volume `storage-data`, données `/bitnami/minio/data`) activé par `deploy.sh remote` pour le backend :

- **Aucun port public** (contrainte : 4 ports publics par équipe). L'API MinIO (`9000`) reste sur le réseau Docker interne (`STORAGE_ENDPOINT=http://minio:9000`) ; la console (`9001`) est bindée uniquement en `127.0.0.1` sur le serveur (`MINIO_CONSOLE_PORT` = `9001` en dev, `9002` en prod) et accessible par tunnel SSH : `ssh -L 9001:127.0.0.1:9001 ubuntu@<IP>` (dev) ou `ssh -L 9002:127.0.0.1:9002 ubuntu@<IP>` (prod).
- **Secrets GitHub Actions à renseigner** (jamais `minioadmin` en prod) : `STORAGE_ACCESS_KEY_DEV`, `STORAGE_SECRET_KEY_DEV`, `STORAGE_ACCESS_KEY_PROD`, `STORAGE_SECRET_KEY_PROD` (respectivement ≥ 3 et ≥ 8 caractères alphanumériques / `-` / `_`). Le pipeline les écrit dans le `.env` distant et les utilise comme `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` ainsi que `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` côté `app`. Si un secret manque, le déploiement échoue explicitement avant toute mise en ligne.
- Le bucket (`taskd`) est créé automatiquement au premier upload ; les identifiants locaux `minioadmin` ne servent qu'au `docker-compose.yml` de développement.

## Arborescence

```
src/
  common/              guards, filters, decorators partagés
  config/              configuration applicative
  database/            pool PostgreSQL
  health/              GET /api/v1/health
  modules/
    identity/          auth/, users/, job-profiles/, cvs/, identity.module.ts
    offer/             offers/, applications/, skills/, tasks/, files/, quiz/
  app.module.ts        composition des modules racine
  configureApp.ts      préfixe /api/v1, cookies, validation
  main.ts              point d'entrée
test/                  e2e Jest (identity/)
migrations/            001-006 + migrate.mjs (runner) + verify/verify_schema.sql
deploy/                artefacts de déploiement
.github/workflows/     CI/CD
```

## Règles d'organisation des modules

- Un domaine = un dossier `src/modules/<domaine>/`, avec un module racine (`identity.module.ts`, etc.) qui compose ses fonctionnalités.
- Une fonctionnalité = un sous-dossier (`auth/`, `users/`, `offers/`, ...) contenant ses contrôleurs, services, repositories, DTO et tests.
- Le code réutilisable va dans `src/common/` ; la configuration dans `src/config/` ; aucun module métier ne dépend d'un autre domaine directement.
- Les e2e sont rangés dans `test/<domaine>/` et suivent le préfixe global `/api/v1`.

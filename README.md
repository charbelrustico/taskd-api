# taskd-api

Backend NestJS de TaskD. Architecture modulaire : les domaines métier vivent dans `src/modules/`, le code transverse dans `src/common/`.

## Prérequis

- Node.js 22+
- pnpm 11.25+ (`corepack enable`)
- Docker pour les tests e2e avec PostgreSQL

## Installation

```bash
pnpm install
```

Les variables attendues sont : `DATABASE_URL`, `JWT_SECRET`, `PORT`, `NODE_ENV`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`. Leurs noms et formats sont décrits dans `.env.example` ; ne jamais committer de `.env`. Le port applicatif attendu par défaut est **3001** (variable `PORT`).

## Commandes

```bash
pnpm build
pnpm typecheck
pnpm lint:ci
pnpm test
pnpm test:e2e
pnpm start:dev
```

## Schéma et authentification

La séquence canonique est `migrations/001` → `005`, avec `migrations/verify/verify_schema.sql` pour la vérifier sur une base vierge. Les anciennes migrations du backend historique (`first_names`, `phone`, `status`, `terms_version`) sont obsolètes.

Au déploiement, `MIGRATE_CMD=node migrations/migrate.mjs` rejoue les fichiers `migrations/[0-9]*.sql` dans l'ordre via `pg`. Le runner ignore `migrations/verify/`, lit `DATABASE_URL` fourni par le pipeline et ferme toujours sa connexion. Les SQL étant idempotents (`IF NOT EXISTS` / `OR REPLACE`), aucune table de suivi n'est créée et les fichiers SQL existants ne sont pas modifiés.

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

## Arborescence

```
src/
  common/              guards, filters, decorators partagés
  config/              configuration applicative
  database/            pool PostgreSQL (inchangé)
  health/              GET /api/v1/health
  modules/
    identity/          auth/, users/, job-profiles/, cvs/, identity.module.ts
    offer/             offers/, applications/, skills/, tasks/, files/, quiz/
  app.module.ts        composition des modules racine
  configureApp.ts      préfixe /api/v1, cookies, validation
  main.ts              point d'entrée
test/                  e2e Jest (identity/)
migrations/            001-005 + migrate.mjs (runner) + verify/verify_schema.sql
deploy/                artefacts de déploiement
.github/workflows/     CI/CD
```

## Règles d'organisation des modules

- Un domaine = un dossier `src/modules/<domaine>/`, avec un module racine (`identity.module.ts`, etc.) qui compose ses fonctionnalités.
- Une fonctionnalité = un sous-dossier (`auth/`, `users/`, `offers/`, ...) contenant ses contrôleurs, services, repositories, DTO et tests.
- Le code réutilisable va dans `src/common/` ; la configuration dans `src/config/` ; aucun module métier ne dépend d'un autre domaine directement.
- Les e2e sont rangés dans `test/<domaine>/` et suivent le préfixe global `/api/v1`.

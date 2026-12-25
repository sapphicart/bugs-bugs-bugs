# Bug tracker

A web dashboard to record and follow issues in projects. It uses Next.js 16 (App Router), Tailwind CSS 4 and
PostgreSQL. Users sign in with [authentik](https://goauthentik.io/).

## Functions

- Projects. Each project has issues.
- Each issue has a type, a status and a priority:
  - Types: Bug, Design, Feature, Improvement, Docs, Task.
  - Statuses: Open, In progress, Resolved, Closed.
  - Priorities: Low, Medium, High, Critical.
- A dashboard: a board with one column for each status, and counts for each priority and each type.
- Filters: project, type, status, priority, assignee and text search.
- Assignment: a user can assign an issue to themselves. Only the assignee can remove the assignment.
- Comments on issues. Only the author can delete a comment.
- Light and dark colours.

## Development environment

The dev server shows changes to the code immediately (hot reload). Changes to styles and components appear
without a page reload.

1. Install the packages:

   ```sh
   npm ci
   ```

2. Set the database connection. Use `DATABASE_URL`, or the PostgreSQL variables `PGHOST`, `PGUSER` and `PGPASSWORD`
   together with `DB_NAME`. Put local values in `.env.local`. Git ignores this file.

3. Start the dev server:

   ```sh
   npm run dev
   ```

4. Open `http://localhost:3001`.

- The dev server uses the schema `bugtracker_dev` and the user `$USER` (`AUTH_MODE=dev`). Thus test data does not go into `bugtracker_prod`.
- Only one dev server can run for this folder at a time.
- If you open the dev server through a proxy, add the proxy host name to `DEV_ORIGINS`. Without it, hot reload does not connect.
- If the proxy serves the app below a path, set `NEXT_BASE_PATH` to that path before you start the dev server.

## Data

- The application makes its schema and tables when it starts. It does not change other schemas.
- Production (`NODE_ENV=production`) uses the schema `bugtracker_prod`. All other environments use `bugtracker_dev`.
  `bugtracker_prod` holds real data only.
- Table names in the SQL have the form `{schema}.table`. The application puts `DB_SCHEMA` in their place.
  It does not use `search_path`, because some connection poolers ignore that setting.
- The schema is in `db/schema.sql`. The allowed values of type, status and priority are also in `src/lib/constants.ts`.
  If you change a list, change it in the two files.
- The database is `DB_NAME`, or the database in `DATABASE_URL`. The app does not use `PGDATABASE`.
- At start, the server writes the database and schema that it uses to the log.
- Without `DATABASE_URL` or `PGPASSWORD`, the app reads the password from `~/.pgpass`.
- The `sessions` table keeps only a SHA-256 hash of each sign-in token, not the token.

## Sign-in modes (`AUTH_MODE`)

| Mode | How it works | When to use it |
|---|---|---|
| `oidc` | The app is an OpenID Connect client of authentik (code flow with PKCE). | Recommended. The app checks the identity itself. |
| `header` (default) | The app reads `X-Authentik-Username` and `X-Authentik-Email` from an authentik forward-auth proxy in front of the app. | Only when all traffic comes through that proxy. A client that reaches the app directly can send these headers too, so this mode alone is not proof of identity. |
| `dev` | Every request is the user `DEV_USER`. | Only for development (`npm run dev`). A production build does not start in this mode. |

### Set up `oidc` mode

1. In authentik, make an OAuth2/OpenID provider (confidential client) and an application for it.
2. Set the redirect URI to `https://<app host>/auth/callback`.
3. Set these variables (keep the secrets out of the repository):

| Variable | Value |
|---|---|
| `AUTH_MODE` | `oidc` |
| `OIDC_ISSUER` | `https://<authentik host>/application/o/<application-slug>/` |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | From the authentik provider |
| `PUBLIC_URL` | `https://<app host>` |
| `SESSION_SECRET` | 32 or more random characters (`openssl rand -base64 48`) |

The username comes from the `preferred_username` claim.

## Deployment

The `Dockerfile` makes a Next.js standalone image that listens on port 3000. The image is not built or tested in Docker yet.

1. Build the image from the `Dockerfile`.
2. Set `DATABASE_URL` as a secret.
3. Set the sign-in variables (refer to "Sign-in modes").
4. Use `/healthz` for the health check.

## Other variables

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` (`3001` for `npm run dev`) | HTTP port |
| `DB_NAME` | set in `src/lib/config.ts` | Database, when `DATABASE_URL` is not set (`PGDATABASE` is not used) |
| `DB_SCHEMA` | `bugtracker_prod` in production, `bugtracker_dev` in all other environments | Schema for the tables |
| `NEXT_BASE_PATH` | empty | Path prefix, set at build time or dev start |
| `DEV_ORIGINS` | `127.0.0.1` | Host names that can use the dev server through a proxy, separated by commas |
| `SESSION_DAYS` | `7` | Duration of a sign-in in `oidc` mode |
| `AUTH_LOGOUT_URL` | `/outpost.goauthentik.io/sign_out` | Sign-out address in `header` mode |

## Checks

```sh
npm run typecheck
npm run lint
npm test
```

`npm test` makes a production build in `.test-build/`. Then it starts the standalone server on a temporary schema
`bugtracker_test_<pid>` and deletes the schema at the end. The tests check the API, the pages, the input checks,
the security headers and the `oidc` sign-in against a local stand-in for authentik.

## Security

- React adds all user text as text, not as HTML. The app sets a Content-Security-Policy and other security headers.
- Requests that change data must have the header `X-Requested-With: bugtracker`. This stops cross-site request forgery.
- All SQL uses parameters. Type, status and priority values are also checked in the database.

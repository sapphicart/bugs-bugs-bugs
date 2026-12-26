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
- Assignment: each user can assign an issue to any user, or remove the assignment. A person is in the list after
  their first sign-in.
- Comments on issues. Only the author can delete a comment.
- Images on descriptions and comments: select, paste or drop PNG, JPEG, GIF or WebP files. The limits are 10 MB for
  each image, and 10 images for each description or comment.
- Light and dark colours.
- A connector for Claude: users tell Claude about a problem in a chat, and Claude files the issue.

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

## Images

The app keeps images in an S3-compatible bucket (for example Backblaze B2). The bucket can be private: the app sends each
image to the browser itself, and only to signed-in users. Without these variables the app works, but users cannot add images.

| Variable | Value |
|---|---|
| `S3_ENDPOINT` | Address of the storage service, for example `https://s3.<region>.example.com` |
| `S3_REGION` | Region of the bucket |
| `S3_BUCKET` | Name of the bucket |
| `S3_PREFIX` | Optional folder in the bucket. It must end with `/` |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | A key that can read, write and delete files in that folder. Keep it secret |

- The files are in `<S3_PREFIX><DB_SCHEMA>/`. Thus development images do not mix with production images.
- The app deletes the file when a user removes the image or deletes the comment.
- If a user uploads an image and does not save the form, the app deletes the image later (after one day at the earliest).
- The app does not change the files. Photos can contain data such as the location where they were taken.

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

## Claude connector

The app is an MCP server at `/mcp`. It has three tools: `list_projects`, `search_bugs` and `create_bug`.
Claude saves an issue at once, with the signed-in user as the reporter. If a similar unfinished issue exists in the project,
the app does not save the new one. It returns the similar issues, and Claude asks the user.

### Claude Code

1. Open **Connect Claude** in the app and create a token.
2. Run the command that the page shows.
3. In a chat, write for example: `File a bug for <project>: the search page is empty.`

### claude.ai and Claude Desktop (optional)

These clients sign in with OAuth.

1. In authentik, make an OAuth2/OpenID provider (public client, with a signing key) and an application for it.
2. Add the redirect URI `https://claude.ai/api/mcp/auth_callback`.
3. Add the scopes `openid`, `profile`, `email` and `offline_access`.
4. Set `PUBLIC_URL`, `MCP_OIDC_ISSUER` and `MCP_OIDC_CLIENT_ID`. The **Connect Claude** page then shows the steps for users.

### Behind a sign-in proxy

Claude cannot use a sign-in page. Let these two paths, and no others, go to the app without the proxy sign-in:

- `/mcp`
- `/.well-known/oauth-protected-resource/mcp`

These paths do not read the `X-Authentik-*` headers. `/mcp` accepts only a personal token or a valid authentik access token.

## Deployment

The `Dockerfile` makes a Next.js standalone image that listens on port 3000. The image is not built or tested in Docker yet.

1. Build the image from the `Dockerfile`.
2. Set `DATABASE_URL` as a secret.
3. Set the sign-in variables (refer to "Sign-in modes").
4. Set the `S3_*` variables to let users add images (refer to "Images").
5. Use `/healthz` for the health check.

## Other variables

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` (`3001` for `npm run dev`) | HTTP port |
| `DB_NAME` | set in `src/lib/config.ts` | Database, when `DATABASE_URL` is not set (`PGDATABASE` is not used) |
| `DB_SCHEMA` | `bugtracker_prod` in production, `bugtracker_dev` in all other environments | Schema for the tables |
| `NEXT_BASE_PATH` | empty | Path prefix, set at build time or dev start |
| `DEV_ORIGINS` | `127.0.0.1` | Host names that can use the dev server through a proxy, separated by commas |
| `PUBLIC_URL` | from the request | Public address of the app, for links in Claude's answers. Necessary for `oidc` mode and `MCP_OIDC_ISSUER` |
| `MCP_OIDC_ISSUER`, `MCP_OIDC_CLIENT_ID` | empty | OAuth sign-in for the Claude connector (refer to "Claude connector") |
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
- Personal tokens for Claude work only at `/mcp`. The database keeps only their SHA-256 hash. The owner can revoke a token.
- The app finds the type of an image from its content, not from its name. It refuses SVG files, because they can contain scripts.
- All SQL uses parameters. Type, status and priority values are also checked in the database.

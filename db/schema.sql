-- Bug tracker schema. Idempotent: safe to run on every start.
-- {schema} is replaced by the application with DB_SCHEMA (default: bugtracker_prod in production, bugtracker_dev otherwise).
-- Allowed values of status, priority and type are also in src/lib/constants.ts.

CREATE TABLE IF NOT EXISTS {schema}.users (
  id           bigserial PRIMARY KEY,
  username     text NOT NULL UNIQUE CHECK (length(username) BETWEEN 1 AND 150),
  email        text CHECK (email IS NULL OR length(email) <= 320),
  display_name text CHECK (display_name IS NULL OR length(display_name) <= 200),
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS {schema}.projects (
  id          bigserial PRIMARY KEY,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  created_by  bigint NOT NULL REFERENCES {schema}.users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS projects_name_uq ON {schema}.projects (lower(name));

CREATE TABLE IF NOT EXISTS {schema}.bugs (
  id          bigserial PRIMARY KEY,
  project_id  bigint NOT NULL REFERENCES {schema}.projects(id) ON DELETE CASCADE,
  title       text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 20000),
  type        text NOT NULL DEFAULT 'bug'
              CHECK (type IN ('bug', 'design', 'feature', 'improvement', 'docs', 'task')),
  status      text NOT NULL DEFAULT 'open'
              CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  priority    text NOT NULL DEFAULT 'medium'
              CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  reporter_id bigint NOT NULL REFERENCES {schema}.users(id),
  assignee_id bigint REFERENCES {schema}.users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bugs_project_idx  ON {schema}.bugs (project_id, status);
CREATE INDEX IF NOT EXISTS bugs_assignee_idx ON {schema}.bugs (assignee_id) WHERE assignee_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS {schema}.comments (
  id         bigserial PRIMARY KEY,
  bug_id     bigint NOT NULL REFERENCES {schema}.bugs(id) ON DELETE CASCADE,
  author_id  bigint NOT NULL REFERENCES {schema}.users(id),
  body       text NOT NULL CONSTRAINT comments_body_check CHECK (length(body) <= 10000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS comments_bug_idx ON {schema}.comments (bug_id, created_at);

-- A comment can be only an image, so an empty body is allowed. Older tables still have the stricter rule.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint
              WHERE conrelid = '{schema}.comments'::regclass AND conname = 'comments_body_check'
                AND pg_get_constraintdef(oid) LIKE '%btrim%') THEN
    ALTER TABLE {schema}.comments DROP CONSTRAINT comments_body_check;
    ALTER TABLE {schema}.comments ADD CONSTRAINT comments_body_check CHECK (length(body) <= 10000);
  END IF;
END $$;

-- Images. The files are in the bucket; object_key is the name there.
-- bug_id NULL: uploaded, but the issue or comment is not saved yet. comment_id NULL: on the description.
CREATE TABLE IF NOT EXISTS {schema}.images (
  id           bigserial PRIMARY KEY,
  uploader_id  bigint NOT NULL REFERENCES {schema}.users(id),
  bug_id       bigint REFERENCES {schema}.bugs(id) ON DELETE CASCADE,
  comment_id   bigint REFERENCES {schema}.comments(id) ON DELETE CASCADE,
  object_key   text NOT NULL UNIQUE,
  content_type text NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
  size         integer NOT NULL CHECK (size > 0),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (comment_id IS NULL OR bug_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS images_bug_idx ON {schema}.images (bug_id);
CREATE INDEX IF NOT EXISTS images_comment_idx ON {schema}.images (comment_id) WHERE comment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS images_unused_idx ON {schema}.images (created_at) WHERE bug_id IS NULL;

-- Sign-in sessions (OIDC mode only). Only a SHA-256 hash of the cookie value
-- is stored, because ws_* databases are readable by the whole team.
CREATE TABLE IF NOT EXISTS {schema}.sessions (
  token_hash text PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES {schema}.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON {schema}.sessions (expires_at);

-- Personal tokens for the Claude connector (/mcp). Only a SHA-256 hash is stored, as for sessions.
CREATE TABLE IF NOT EXISTS {schema}.api_tokens (
  id           bigserial PRIMARY KEY,
  user_id      bigint NOT NULL REFERENCES {schema}.users(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  token_hash   text NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX IF NOT EXISTS api_tokens_user_idx ON {schema}.api_tokens (user_id);

CREATE TABLE recipes (
  id TEXT PRIMARY KEY,
  creation_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
  raw_text TEXT NOT NULL DEFAULT ''
);

CREATE TABLE recipe_versions (
  recipe_id TEXT NOT NULL REFERENCES recipes(id),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  content TEXT NOT NULL CHECK (json_valid(content)),
  saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (recipe_id, revision)
);

CREATE TABLE source_photos (
  recipe_id TEXT NOT NULL REFERENCES recipes(id),
  page INTEGER NOT NULL CHECK (page BETWEEN 1 AND 4),
  image BLOB NOT NULL,
  PRIMARY KEY (recipe_id, page)
);

CREATE TABLE owner_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON owner_sessions(expires_at);

CREATE TABLE rate_limits (
  scope TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX rate_limits_expiry ON rate_limits(expires_at);

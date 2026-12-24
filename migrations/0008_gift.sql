CREATE TABLE IF NOT EXISTS dish_covers (
  recipe_id TEXT NOT NULL REFERENCES recipes(id),
  slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 4),
  image BLOB NOT NULL,
  PRIMARY KEY(recipe_id,slot)
);
CREATE TABLE IF NOT EXISTS deleted_recipes (
  id TEXT PRIMARY KEY, ticket TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL,
  creation_key TEXT NOT NULL, created_at TEXT NOT NULL, favorite INTEGER NOT NULL,
  raw_text TEXT NOT NULL, source_url TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS deleted_versions (
  recipe_id TEXT NOT NULL REFERENCES deleted_recipes(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, content TEXT NOT NULL, saved_at TEXT NOT NULL, PRIMARY KEY(recipe_id,revision)
);
CREATE TABLE IF NOT EXISTS deleted_sources (
  recipe_id TEXT NOT NULL REFERENCES deleted_recipes(id) ON DELETE CASCADE,
  page INTEGER NOT NULL, image BLOB NOT NULL, PRIMARY KEY(recipe_id,page)
);
CREATE TABLE IF NOT EXISTS deleted_covers (
  recipe_id TEXT NOT NULL REFERENCES deleted_recipes(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL, image BLOB NOT NULL, PRIMARY KEY(recipe_id,slot)
);
CREATE TABLE IF NOT EXISTS deleted_history (
  id TEXT PRIMARY KEY, recipe_id TEXT NOT NULL REFERENCES deleted_recipes(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL, cooked_on TEXT NOT NULL, note TEXT NOT NULL, scale TEXT NOT NULL, photo BLOB
);
CREATE INDEX IF NOT EXISTS deleted_expiry ON deleted_recipes(expires);
CREATE INDEX IF NOT EXISTS deleted_log_recipe ON deleted_history(recipe_id);

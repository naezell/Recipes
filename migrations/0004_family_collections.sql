CREATE TABLE collections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE collection_recipes (
  collection_id TEXT NOT NULL REFERENCES collections(id),
  recipe_id TEXT NOT NULL REFERENCES recipes(id),
  added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (collection_id, recipe_id)
);

CREATE TABLE collection_links (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  collection_id TEXT NOT NULL REFERENCES collections(id),
  name TEXT NOT NULL,
  include_notes INTEGER NOT NULL CHECK (include_notes IN (0, 1)),
  include_photos INTEGER NOT NULL CHECK (include_photos IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TEXT
);

CREATE TABLE collection_link_recipes (
  link_id TEXT NOT NULL REFERENCES collection_links(id),
  position INTEGER NOT NULL,
  recipe_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (link_id, position),
  FOREIGN KEY (recipe_id, revision) REFERENCES recipe_versions(recipe_id, revision)
);

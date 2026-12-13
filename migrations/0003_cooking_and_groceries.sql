CREATE TABLE grocery_items (
  id TEXT PRIMARY KEY,
  line TEXT NOT NULL,
  checked INTEGER NOT NULL DEFAULT 0 CHECK (checked IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE meal_queue (
  recipe_id TEXT PRIMARY KEY REFERENCES recipes(id),
  list TEXT NOT NULL CHECK (list IN ('want', 'week')),
  planned_for TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cooking_log (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  cooked_on TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  scale TEXT NOT NULL DEFAULT '1',
  photo BLOB,
  FOREIGN KEY (recipe_id, revision) REFERENCES recipe_versions(recipe_id, revision)
);
CREATE INDEX cooking_log_recipe ON cooking_log(recipe_id, cooked_on DESC);

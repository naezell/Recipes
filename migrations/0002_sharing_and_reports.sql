CREATE TABLE share_links (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  recipe_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  include_notes INTEGER NOT NULL CHECK (include_notes IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TEXT,
  FOREIGN KEY (recipe_id, revision) REFERENCES recipe_versions(recipe_id, revision)
);
CREATE INDEX share_links_recipe ON share_links(recipe_id, revoked_at, created_at);

CREATE TABLE problem_reports (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  comment TEXT NOT NULL,
  screen TEXT NOT NULL,
  recipe_id TEXT,
  revision INTEGER,
  recipe_title TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (recipe_id, revision) REFERENCES recipe_versions(recipe_id, revision)
);
CREATE INDEX problem_reports_status ON problem_reports(status, created_at);

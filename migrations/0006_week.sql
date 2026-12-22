CREATE TABLE week_meals (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  recipe_id TEXT NOT NULL REFERENCES recipes(id),
  scale TEXT NOT NULL,
  shopped INTEGER NOT NULL DEFAULT 0 CHECK (shopped IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX week_days ON week_meals(day);

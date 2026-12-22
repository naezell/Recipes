ALTER TABLE recipes ADD COLUMN source_url TEXT NOT NULL DEFAULT '';
CREATE INDEX recipes_source_url ON recipes(source_url) WHERE source_url <> '';

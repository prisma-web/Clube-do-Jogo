BEGIN;
ALTER TABLE published_games ADD COLUMN IF NOT EXISTS listed boolean NOT NULL DEFAULT true;
GRANT UPDATE(listed) ON published_games TO catalog_publisher;
COMMIT;

BEGIN;

CREATE INDEX IF NOT EXISTS published_games_announced ON cgdb.published_games (((payload->>'announced_at') COLLATE "C") DESC) WHERE listed;
CREATE INDEX IF NOT EXISTS published_games_upcoming ON cgdb.published_games ((COALESCE((payload->>'release_date') || '~', payload->>'release_year', CASE WHEN (payload->>'awaiting_release')='true' THEN '~' END) COLLATE "C")) WHERE listed;

COMMIT;

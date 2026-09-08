BEGIN;
CREATE INDEX IF NOT EXISTS external_game_ids_game ON external_game_ids(game_id);
CREATE INDEX IF NOT EXISTS external_game_ids_lookup ON external_game_ids(external_id);
GRANT SELECT ON external_game_ids TO catalog_reader;
COMMIT;

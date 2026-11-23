-- One demand point per member and game: "Solicitar" can no longer be repeated to inflate a
-- game's queue priority (ln(1+demand)*20). Additive; existing demand values are kept.
BEGIN;
CREATE TABLE IF NOT EXISTS catalog_demand (
  game_id uuid NOT NULL REFERENCES catalog_index(id) ON DELETE CASCADE,
  requester uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, requester)
);
GRANT SELECT, INSERT ON catalog_demand TO catalog_app;
COMMIT;

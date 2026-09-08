-- Additive correction for installations that already created 007 before
-- player modes were separated from structural game modes.
DO $$
BEGIN
  ALTER TABLE game_classifications
    DROP CONSTRAINT IF EXISTS game_classifications_kind_check;
  ALTER TABLE game_classifications
    ADD CONSTRAINT game_classifications_kind_check
    CHECK(kind IN ('genre','theme','game_mode','player_mode','perspective','platform','age_rating','original_language','supported_language','accessibility','crossplay','cross_save','system_requirement','official_website','store'));
END $$;

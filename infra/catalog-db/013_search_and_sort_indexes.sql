BEGIN;
CREATE INDEX IF NOT EXISTS catalog_index_title_words ON catalog_index USING gin ((btrim(regexp_replace(translate(lower(title), 'áàâãäåāăąçćčďéèêëēėęěíìîïīįłñńňóòôõöøōőřśšşťúùûüūůűųýÿžźż', 'aaaaaaaaacccdeeeeeeeeiiiiiilnnnoooooooorssstuuuuuuuuyyzzz'), '[^a-z0-9]+', ' ', 'g'))) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS catalog_index_title_initials ON catalog_index ((regexp_replace(btrim(regexp_replace(translate(lower(title), 'áàâãäåāăąçćčďéèêëēėęěíìîïīįłñńňóòôõöøōőřśšşťúùûüūůűųýÿžźż', 'aaaaaaaaacccdeeeeeeeeiiiiiilnnnoooooooorssstuuuuuuuuyyzzz'), '[^a-z0-9]+', ' ', 'g')), '([a-z0-9])[a-z0-9]*\s*', '\1', 'g')) text_pattern_ops);
CREATE INDEX IF NOT EXISTS catalog_index_alias_words ON catalog_index USING gin ((btrim(regexp_replace(translate(lower(coalesce(aliases[1],'')||' '||coalesce(aliases[2],'')||' '||coalesce(aliases[3],'')||' '||coalesce(aliases[4],'')||' '||coalesce(aliases[5],'')||' '||coalesce(aliases[6],'')||' '||coalesce(aliases[7],'')||' '||coalesce(aliases[8],'')), 'áàâãäåāăąçćčďéèêëēėęěíìîïīįłñńňóòôõöøōőřśšşťúùûüūůűųýÿžźż', 'aaaaaaaaacccdeeeeeeeeiiiiiilnnnoooooooorssstuuuuuuuuyyzzz'), '[^a-z0-9]+', ' ', 'g'))) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS catalog_index_alias_overflow ON catalog_index (id) WHERE cardinality(aliases) > 8 OR array_lower(aliases, 1) <> 1 OR array_ndims(aliases) <> 1;
CREATE INDEX IF NOT EXISTS catalog_index_priority ON catalog_index (priority DESC);
CREATE INDEX IF NOT EXISTS published_games_release_end ON published_games ((COALESCE((payload->>'release_date') || '~', payload->>'release_year') COLLATE "C")) WHERE listed;
CREATE INDEX IF NOT EXISTS published_games_rating ON published_games (((payload->>'average_rating')::numeric) DESC NULLS LAST) WHERE listed;
CREATE INDEX IF NOT EXISTS published_games_year ON published_games (((payload->>'release_year')::int)) WHERE listed;
CREATE INDEX IF NOT EXISTS published_games_release ON published_games
  ((COALESCE(payload->>'release_date', payload->>'release_year') COLLATE "C") DESC NULLS LAST) WHERE listed;
COMMIT;

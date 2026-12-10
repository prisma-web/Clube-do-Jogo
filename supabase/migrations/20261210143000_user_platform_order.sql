BEGIN;

ALTER TABLE public.user_platforms ADD COLUMN IF NOT EXISTS position smallint;
ALTER TABLE public.user_platforms DROP CONSTRAINT IF EXISTS user_platforms_position_range;
ALTER TABLE public.user_platforms ADD CONSTRAINT user_platforms_position_range CHECK (position IS NULL OR position BETWEEN 1 AND 100);

CREATE OR REPLACE FUNCTION public.reorder_my_platforms(platform_ids integer[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
 IF me IS NULL OR NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 IF platform_ids IS NULL
    OR cardinality(platform_ids) > 100
    OR array_position(platform_ids, NULL) IS NOT NULL
    OR cardinality(platform_ids) <> (SELECT count(DISTINCT p) FROM unnest(platform_ids) p) THEN
  RAISE EXCEPTION 'platform_reorder_invalid' USING ERRCODE = 'P0001', HINT = 'A ordem dos consoles é inválida. Recarregue e ordene de novo.';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('user_platforms:' || me::text, 0));
 UPDATE user_platforms u SET position = NULL
 WHERE u.user_id = me AND u.position IS NOT NULL AND NOT (u.igdb_platform_id = ANY (platform_ids));
 UPDATE user_platforms u SET position = t.n
 FROM unnest(platform_ids) WITH ORDINALITY AS t(id, n)
 WHERE u.user_id = me AND u.igdb_platform_id = t.id AND u.position IS DISTINCT FROM t.n;
END $$;

REVOKE ALL ON FUNCTION public.reorder_my_platforms(integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_my_platforms(integer[]) TO authenticated, service_role;

COMMIT;

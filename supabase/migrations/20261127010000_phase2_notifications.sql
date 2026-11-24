-- Phase 2 (docs/product-direction.md §5, §9): in-app notifications and per-person push.
--
-- user_notifications is the Atividade inbox. Rows are created only by SECURITY DEFINER code
-- (notify_users, called from triggers and RPC steps of the later 20261127* migrations); a member
-- reads their own rows and may change only read_at.
--
-- Push for these notifications leaves through the existing notification_outbox, one row per
-- recipient (recipient_user_id + notification_id). The operations worker
-- (apps/operations-worker/src/notifications.ts) broadcasts every row in state 'pending' /
-- 'retryable_failure' / 'sending' to the whole club, so per-person rows use their own states and
-- that worker never sees them:
--   user_pending -> user_sending -> sent | user_retry -> ... | failed | cancelled
-- They are claimed by /api/push/worker (claim_user_push_jobs / complete_user_push_job, service
-- role), which sends web push and queues native push through the existing delivery code.
-- A job is cancelled instead of delivered when the person already read the notification, left
-- the club, turned push off, or the job is older than a day.
--
-- Rules enforced here for every notification: never notify the actor, never notify someone who
-- blocked the actor, one row per (person, dedupe_key).
--
-- Additive and idempotent: new table, new nullable columns on notification_outbox, new functions.
-- consume_request_limit keeps every existing bucket and gains the phase 2 ones.
BEGIN;

-- Request-limit buckets used by the phase 2 RPCs (per account, per minute).
CREATE OR REPLACE FUNCTION public.consume_request_limit(bucket_name text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cap integer; count_now integer;
BEGIN
 IF auth.uid() IS NULL THEN RETURN false; END IF;
 cap = CASE bucket_name
   WHEN 'catalog' THEN 60 WHEN 'invite' THEN 10 WHEN 'checkout' THEN 5 WHEN 'push' THEN 20
   WHEN 'comment' THEN 20 WHEN 'notes' THEN 20 WHEN 'push-record' THEN 20
   WHEN 'meeting' THEN 60 WHEN 'message' THEN 30 WHEN 'diary' THEN 60 WHEN 'social' THEN 30
   ELSE NULL END;
 IF cap IS NULL THEN RETURN false; END IF;
 INSERT INTO request_limits(bucket, actor, window_start, hits) VALUES (bucket_name, auth.uid(), now(), 1)
 ON CONFLICT (bucket, actor) DO UPDATE SET
  hits = CASE WHEN request_limits.window_start < now() - interval '1 minute' THEN 1 ELSE request_limits.hits + 1 END,
  window_start = CASE WHEN request_limits.window_start < now() - interval '1 minute' THEN now() ELSE request_limits.window_start END
 RETURNING hits INTO count_now;
 RETURN count_now <= cap;
END $$;
REVOKE ALL ON FUNCTION public.consume_request_limit(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_request_limit(text) TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.user_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 club_id uuid REFERENCES public.clubs(id),
 kind text NOT NULL,
 actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 payload jsonb NOT NULL DEFAULT '{}',
 href text NOT NULL,
 dedupe_key text,
 read_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT user_notifications_kind_check CHECK (kind IN (
  'meeting_proposed', 'meeting_created', 'meeting_scheduled', 'meeting_changed', 'meeting_cancelled',
  'meeting_rsvp_reminder', 'meeting_reminder',
  'message_reply', 'message_mention', 'message_new',
  'cycle_started', 'invite_accepted', 'ranking_leader', 'vote_threshold')),
 CONSTRAINT user_notifications_href_limit CHECK (href ~ '^/' AND char_length(href) <= 512),
 CONSTRAINT user_notifications_payload_limit CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 4096)
);
-- Inbox page (newest first, keyset on created_at/id) and the unread badge (total and per club).
CREATE INDEX IF NOT EXISTS user_notifications_feed ON public.user_notifications (user_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS user_notifications_unread ON public.user_notifications (user_id, club_id) WHERE read_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS user_notifications_dedupe ON public.user_notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_notifications_actor ON public.user_notifications (actor_id) WHERE actor_id IS NOT NULL;

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS session_assurance ON public.user_notifications;
CREATE POLICY session_assurance ON public.user_notifications AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.session_assured())) WITH CHECK ((SELECT public.session_assured()));
DROP POLICY IF EXISTS notifications_read_own ON public.user_notifications;
CREATE POLICY notifications_read_own ON public.user_notifications FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS notifications_mark_own ON public.user_notifications;
CREATE POLICY notifications_mark_own ON public.user_notifications FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
REVOKE ALL ON public.user_notifications FROM anon, authenticated;
GRANT SELECT ON public.user_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.user_notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_notifications TO service_role;

-- Per-person push jobs in the existing outbox.
ALTER TABLE public.notification_outbox ADD COLUMN IF NOT EXISTS recipient_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.notification_outbox ADD COLUMN IF NOT EXISTS notification_id uuid REFERENCES public.user_notifications(id) ON DELETE CASCADE;
ALTER TABLE public.notification_outbox ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS notification_outbox_user_due ON public.notification_outbox (available_at)
  WHERE recipient_user_id IS NOT NULL AND state IN ('user_pending', 'user_retry', 'user_sending');
CREATE INDEX IF NOT EXISTS notification_outbox_notification ON public.notification_outbox (notification_id) WHERE notification_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS notification_outbox_recipient ON public.notification_outbox (recipient_user_id) WHERE recipient_user_id IS NOT NULL;

-- Creates one notification per recipient and, when push_title is given, one push job each.
-- recipients: candidate ids (duplicates, NULLs and the actor are dropped; people who blocked the
--   actor are dropped). push_recipients: NULL = push to everyone notified, otherwise only to
--   these. Returns how many notifications were created. Internal: no client may call it.
CREATE OR REPLACE FUNCTION public.notify_users(
  recipients uuid[], target_club uuid, target_kind text, target_actor uuid, target_payload jsonb,
  target_href text, push_title text DEFAULT NULL, push_body text DEFAULT NULL,
  target_dedupe text DEFAULT NULL, push_recipients uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE created integer; tag text;
BEGIN
 IF recipients IS NULL OR cardinality(recipients) = 0 THEN RETURN 0; END IF;
 tag = concat_ws(':', 'club', target_club::text, target_kind,
   coalesce(target_payload->>'meeting_id', target_payload->>'thread_id', target_payload->>'cycle_id'));
 WITH targets AS (
  SELECT DISTINCT u.id FROM unnest(recipients) AS u(id)
  WHERE u.id IS NOT NULL AND u.id IS DISTINCT FROM target_actor
    AND (target_actor IS NULL OR NOT EXISTS (
      SELECT 1 FROM user_blocks b WHERE b.user_id = u.id AND b.blocked_user_id = target_actor))
 ), made AS (
  INSERT INTO user_notifications (user_id, club_id, kind, actor_id, payload, href, dedupe_key)
  SELECT t.id, target_club, target_kind, target_actor, coalesce(target_payload, '{}'::jsonb), target_href, target_dedupe
  FROM targets t
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
  RETURNING id, user_id
 ), queued AS (
  INSERT INTO notification_outbox (club_id, event_key, payload, state, recipient_user_id, notification_id)
  SELECT target_club, 'user:' || m.id,
   jsonb_build_object('type', 'user', 'kind', target_kind, 'title', push_title,
     'body', coalesce(push_body, 'Abra o clube para acompanhar.'), 'url', target_href, 'tag', tag),
   'user_pending', m.user_id, m.id
  FROM made m
  WHERE push_title IS NOT NULL AND target_club IS NOT NULL
    AND (push_recipients IS NULL OR m.user_id = ANY (push_recipients))
    AND NOT EXISTS (SELECT 1 FROM account_preferences p WHERE p.user_id = m.user_id AND NOT p.push_enabled)
  ON CONFLICT (event_key) DO NOTHING
  RETURNING 1
 )
 SELECT count(*) INTO created FROM made;
 RETURN created;
END $$;

CREATE OR REPLACE FUNCTION public.mark_notifications_read(ids uuid[] DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE changed integer;
BEGIN
 IF NOT session_assured() THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
 UPDATE user_notifications n SET read_at = now()
 WHERE n.user_id = auth.uid() AND n.read_at IS NULL AND (ids IS NULL OR n.id = ANY (ids));
 GET DIAGNOSTICS changed = ROW_COUNT;
 RETURN changed;
END $$;

CREATE OR REPLACE FUNCTION public.unread_notification_count() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT CASE WHEN session_assured()
  THEN (SELECT count(*)::int FROM user_notifications n WHERE n.user_id = auth.uid() AND n.read_at IS NULL)
  ELSE 0 END;
$$;

-- {"total": n, "clubs": {"<club id>": n, ...}} for the sidebar and club switcher badges.
CREATE OR REPLACE FUNCTION public.unread_notification_summary() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object(
  'total', coalesce(sum(c.n), 0)::int,
  'clubs', coalesce(jsonb_object_agg(c.club_id, c.n) FILTER (WHERE c.club_id IS NOT NULL), '{}'::jsonb))
 FROM (SELECT n.club_id, count(*)::int AS n FROM user_notifications n
       WHERE n.user_id = auth.uid() AND n.read_at IS NULL AND session_assured() GROUP BY n.club_id) c;
$$;

-- Worker side. Claims due per-person push jobs (5 minute lease, at most 5 attempts) after
-- cancelling the ones that should no longer be delivered.
CREATE OR REPLACE FUNCTION public.claim_user_push_jobs(target_limit integer DEFAULT 50)
RETURNS TABLE (job_id uuid, recipient_user_id uuid, club_id uuid, event_key text, message jsonb, attempt integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
 UPDATE notification_outbox o
 SET state = CASE WHEN o.attempts >= 5 THEN 'failed' ELSE 'cancelled' END, lease_until = NULL,
     last_error = CASE WHEN o.attempts >= 5 THEN coalesce(o.last_error, 'attempts_exhausted') ELSE 'not_deliverable' END
 WHERE o.recipient_user_id IS NOT NULL
   AND (o.state IN ('user_pending', 'user_retry') OR (o.state = 'user_sending' AND o.lease_until < now()))
   AND (o.attempts >= 5
     OR o.created_at < now() - interval '1 day'
     OR NOT EXISTS (SELECT 1 FROM user_notifications n WHERE n.id = o.notification_id AND n.read_at IS NULL)
     OR NOT EXISTS (SELECT 1 FROM club_memberships m JOIN clubs c ON c.id = m.club_id AND c.archived_at IS NULL
                    WHERE m.club_id = o.club_id AND m.user_id = o.recipient_user_id AND m.status = 'active')
     OR EXISTS (SELECT 1 FROM account_preferences p WHERE p.user_id = o.recipient_user_id AND NOT p.push_enabled));
 RETURN QUERY
 WITH next AS (
  SELECT o.id FROM notification_outbox o
  WHERE o.recipient_user_id IS NOT NULL
    AND ((o.state IN ('user_pending', 'user_retry') AND o.available_at <= now())
      OR (o.state = 'user_sending' AND o.lease_until < now()))
  ORDER BY o.available_at
  LIMIT greatest(1, least(coalesce(target_limit, 50), 200))
  FOR UPDATE SKIP LOCKED
 )
 UPDATE notification_outbox o
 SET state = 'user_sending', attempts = o.attempts + 1, lease_until = now() + interval '5 minutes'
 FROM next WHERE o.id = next.id
 RETURNING o.id, o.recipient_user_id, o.club_id, o.event_key, o.payload, o.attempts;
END $$;

CREATE OR REPLACE FUNCTION public.complete_user_push_job(target_job uuid, delivered boolean, error_code text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result text;
BEGIN
 UPDATE notification_outbox o
 SET state = CASE WHEN delivered THEN 'sent' WHEN o.attempts >= 5 THEN 'failed' ELSE 'user_retry' END,
     lease_until = NULL,
     last_error = CASE WHEN delivered THEN NULL ELSE left(coalesce(error_code, 'delivery_failed'), 200) END,
     available_at = CASE WHEN delivered THEN o.available_at
                         ELSE now() + make_interval(secs => least(3600, 30 * power(2, o.attempts)::int)) END
 WHERE o.id = target_job AND o.recipient_user_id IS NOT NULL AND o.state = 'user_sending'
 RETURNING o.state INTO result;
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.notify_users(uuid[], uuid, text, uuid, jsonb, text, text, text, text, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_user_push_jobs(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_user_push_job(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_notifications_read(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unread_notification_count() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unread_notification_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_users(uuid[], uuid, text, uuid, jsonb, text, text, text, text, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_user_push_jobs(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_user_push_job(uuid, boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_notifications_read(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unread_notification_count() TO authenticated;
GRANT EXECUTE ON FUNCTION public.unread_notification_summary() TO authenticated;

COMMIT;

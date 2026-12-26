BEGIN;

ALTER FUNCTION public.thread_message_items(text, uuid, uuid[], timestamptz, integer) SET plan_cache_mode TO 'force_custom_plan';

COMMIT;

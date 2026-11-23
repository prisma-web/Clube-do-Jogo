BEGIN;
ALTER TABLE public.notification_outbox ADD COLUMN lease_until timestamptz;
ALTER TABLE public.notification_outbox ADD COLUMN last_error text;
CREATE TABLE public.notification_deliveries(event_id uuid NOT NULL REFERENCES public.notification_outbox(id),subscription_id uuid NOT NULL,state text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(event_id,subscription_id));
ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON notification_deliveries TO service_role;
CREATE INDEX notification_outbox_pending ON public.notification_outbox(state,available_at);
COMMIT;

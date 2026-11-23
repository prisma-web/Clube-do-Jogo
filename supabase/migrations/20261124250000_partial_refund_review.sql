BEGIN;
CREATE TABLE public.billing_manual_reviews(
 event_id text PRIMARY KEY,order_id uuid NOT NULL REFERENCES public.checkout_orders(id),
 reason text NOT NULL CHECK(reason='partial_refund'),payload jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','resolved')),
 created_at timestamptz NOT NULL DEFAULT now(),resolved_at timestamptz
);
ALTER TABLE public.billing_manual_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_manual_reviews FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.billing_manual_reviews TO service_role;
COMMIT;

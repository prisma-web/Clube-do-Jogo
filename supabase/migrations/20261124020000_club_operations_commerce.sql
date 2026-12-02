-- ci: destructive-approved the only dynamic statement is GRANT EXECUTE ON FUNCTION fulfill_order to service_role inside a DO block; no data change
BEGIN;
CREATE TABLE public.theme_catalog(id text PRIMARY KEY,name text NOT NULL,price_cents integer NOT NULL DEFAULT 300 CHECK(price_cents=300),active boolean NOT NULL DEFAULT true);
INSERT INTO public.theme_catalog(id,name) VALUES('deluxe','Deluxe'),('retro-tech','Retro Tech'),('peaceful-island','Ilha Pacífica'),('luminous-grove','Bosque Luminoso'),('cosmic-campfire','Fogueira Cósmica');
CREATE TABLE public.checkout_orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid NOT NULL REFERENCES public.clubs(id),buyer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 product text NOT NULL CHECK(product IN ('theme','premium')),theme_id text REFERENCES public.theme_catalog(id),months integer CHECK(months IN (1,3,6,12)),
 amount_cents integer NOT NULL CHECK(amount_cents>0),currency text NOT NULL DEFAULT 'brl' CHECK(currency='brl'),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','failed','expired','refunded','disputed')),
 provider_session text UNIQUE,created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((product='theme' AND theme_id IS NOT NULL AND months IS NULL) OR (product='premium' AND theme_id IS NULL AND months IS NOT NULL))
);
CREATE TABLE public.billing_webhook_events(id text PRIMARY KEY,order_id uuid REFERENCES public.checkout_orders(id),event_type text NOT NULL,received_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.club_theme_licenses(club_id uuid NOT NULL REFERENCES public.clubs(id),theme_id text NOT NULL REFERENCES public.theme_catalog(id),order_id uuid NOT NULL REFERENCES public.checkout_orders(id),revoked_at timestamptz,PRIMARY KEY(club_id,theme_id));
CREATE TABLE public.notification_outbox(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),club_id uuid NOT NULL REFERENCES public.clubs(id),event_key text NOT NULL UNIQUE,payload jsonb NOT NULL,state text NOT NULL DEFAULT 'pending',attempts int NOT NULL DEFAULT 0,available_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.checkout_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_theme_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.theme_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY themes_read ON public.theme_catalog FOR SELECT TO authenticated USING(active);
CREATE POLICY orders_read ON public.checkout_orders FOR SELECT TO authenticated USING(buyer_id=auth.uid() OR public.club_role(club_id)='owner');
CREATE POLICY licenses_read ON public.club_theme_licenses FOR SELECT TO authenticated USING(public.club_role(club_id) IS NOT NULL);
CREATE OR REPLACE FUNCTION public.fulfill_order(event_id text,target_order uuid,event_type text,paid_amount integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE purchase checkout_orders; starts timestamptz;
BEGIN
 SELECT * INTO purchase FROM checkout_orders WHERE id=target_order FOR UPDATE;
 IF NOT FOUND OR purchase.amount_cents<>paid_amount THEN RAISE EXCEPTION 'Order mismatch'; END IF;
 INSERT INTO billing_webhook_events(id,order_id,event_type) VALUES(event_id,target_order,event_type) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN; END IF;
 PERFORM 1 FROM clubs WHERE id=purchase.club_id FOR UPDATE;
 IF event_type IN ('refunded','disputed') THEN
  UPDATE checkout_orders SET status=event_type WHERE id=target_order;
  UPDATE club_theme_licenses SET revoked_at=now() WHERE order_id=target_order;
  UPDATE club_boosts SET revoked_at=now() WHERE order_id=target_order;
  UPDATE club_settings SET active_theme='original' WHERE club_id=purchase.club_id AND active_theme=purchase.theme_id;
 ELSIF event_type='paid' AND purchase.status IN ('pending','failed','expired') THEN
  IF purchase.product='theme' THEN
   IF EXISTS(SELECT 1 FROM club_theme_licenses WHERE club_id=purchase.club_id AND theme_id=purchase.theme_id AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Theme already owned; refund duplicate payment'; END IF;
   INSERT INTO club_theme_licenses(club_id,theme_id,order_id) VALUES(purchase.club_id,purchase.theme_id,purchase.id)
   ON CONFLICT(club_id,theme_id) DO UPDATE SET order_id=EXCLUDED.order_id,revoked_at=NULL;
  ELSE
   SELECT greatest(now(),coalesce(max(ends_at),now())) INTO starts FROM club_boosts WHERE club_id=purchase.club_id AND revoked_at IS NULL;
   INSERT INTO club_boosts(club_id,purchaser_id,order_id,starts_at,ends_at) VALUES(purchase.club_id,purchase.buyer_id,purchase.id,starts,starts+make_interval(months=>purchase.months));
  END IF;
  UPDATE checkout_orders SET status='paid' WHERE id=target_order;
 ELSIF event_type IN ('expired','failed') AND purchase.status='pending' THEN UPDATE checkout_orders SET status=event_type WHERE id=target_order;
 END IF;
 INSERT INTO club_audit_events(club_id,action,payload) VALUES(purchase.club_id,'billing.'||event_type,jsonb_build_object('order_id',target_order));
END $$;
REVOKE ALL ON FUNCTION public.fulfill_order(text,uuid,text,integer) FROM PUBLIC,authenticated,anon;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN GRANT EXECUTE ON FUNCTION public.fulfill_order(text,uuid,text,integer) TO service_role; END IF; END $$;
CREATE OR REPLACE FUNCTION public.manage_club_member(target_club uuid,target_user uuid,action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor text; target text;
BEGIN
 PERFORM 1 FROM clubs WHERE id=target_club FOR UPDATE;
 actor=club_role(target_club);SELECT role INTO target FROM club_memberships WHERE club_id=target_club AND user_id=target_user AND status='active';
 IF actor IS NULL OR target IS NULL THEN RAISE EXCEPTION 'Membership required' USING ERRCODE='42501'; END IF;
 IF action='leave' AND target_user=auth.uid() AND actor<>'owner' THEN UPDATE club_memberships SET status='left' WHERE club_id=target_club AND user_id=target_user;
 ELSIF action='transfer' AND actor='owner' AND target_user<>auth.uid() THEN
  UPDATE club_memberships SET role='admin' WHERE club_id=target_club AND user_id=auth.uid();
  UPDATE club_memberships SET role='owner' WHERE club_id=target_club AND user_id=target_user;
 ELSIF action IN ('admin','member') AND actor='owner' AND target<>'owner' THEN UPDATE club_memberships SET role=action WHERE club_id=target_club AND user_id=target_user;
 ELSIF action IN ('removed','banned') AND actor IN ('admin','owner') AND target<>'owner' AND (target='member' OR actor='owner') THEN UPDATE club_memberships SET status=action WHERE club_id=target_club AND user_id=target_user;
 ELSE RAISE EXCEPTION 'Action not permitted' USING ERRCODE='42501'; END IF;
 INSERT INTO club_audit_events(club_id,actor_id,action,payload) VALUES(target_club,auth.uid(),'member.'||action,jsonb_build_object('user_id',target_user));
END $$;
CREATE OR REPLACE FUNCTION public.validate_club_settings() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=NEW.timezone) THEN RAISE EXCEPTION 'Invalid timezone'; END IF;
 IF NEW.active_theme<>'original' AND NOT EXISTS(SELECT 1 FROM club_theme_licenses WHERE club_id=NEW.club_id AND theme_id=NEW.active_theme AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Theme not owned'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER club_settings_validate BEFORE UPDATE ON public.club_settings FOR EACH ROW EXECUTE FUNCTION public.validate_club_settings();
CREATE OR REPLACE FUNCTION public.set_scoped_club_game(target_club uuid,selected_game_id uuid,mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE active club_cycles; cycle_month text; duration integer; event uuid;
BEGIN
 IF club_role(target_club) NOT IN ('admin','owner') OR club_role(target_club) IS NULL THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 IF mode NOT IN ('current','next') THEN RAISE EXCEPTION 'Invalid mode'; END IF;
 PERFORM 1 FROM clubs WHERE id=target_club FOR UPDATE;
 SELECT * INTO active FROM club_cycles WHERE club_id=target_club AND status='active';
 SELECT cycle_days INTO duration FROM club_settings WHERE club_id=target_club;
 cycle_month=coalesce(active.month,to_char(now(),'YYYY-MM'));
 IF mode='next' AND active.id IS NOT NULL THEN
  UPDATE club_cycles SET status='closed',closed_at=now() WHERE id=active.id;
  cycle_month=to_char(to_date(active.month||'-01','YYYY-MM-DD')+interval '1 month','YYYY-MM');
 END IF;
 INSERT INTO club_cycles(club_id,month,game_id,status,selected_by,ends_at) VALUES(target_club,cycle_month,selected_game_id,'active',auth.uid(),now()+make_interval(days=>duration))
 ON CONFLICT(club_id,month) DO UPDATE SET game_id=EXCLUDED.game_id,selected_by=auth.uid();
 INSERT INTO club_audit_events(club_id,actor_id,action,payload) VALUES(target_club,auth.uid(),'cycle.select',jsonb_build_object('month',cycle_month,'game_id',selected_game_id,'previous_game_id',active.game_id)) RETURNING id INTO event;
 RETURN jsonb_build_object('event_id',event,'month',cycle_month);
END $$;
COMMIT;

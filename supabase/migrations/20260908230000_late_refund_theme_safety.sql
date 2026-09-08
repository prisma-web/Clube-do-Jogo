BEGIN;
CREATE OR REPLACE FUNCTION public.fulfill_order(event_id text,target_order uuid,event_type text,paid_amount integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE purchase checkout_orders; starts timestamptz;
BEGIN
 IF event_type NOT IN ('paid','refunded','disputed','expired','failed') OR length(event_id) NOT BETWEEN 1 AND 255 THEN RAISE EXCEPTION 'Invalid billing event'; END IF;
 SELECT * INTO purchase FROM checkout_orders WHERE id=target_order FOR UPDATE;
 IF NOT FOUND OR purchase.amount_cents<>paid_amount THEN RAISE EXCEPTION 'Order mismatch'; END IF;
 INSERT INTO billing_webhook_events(id,order_id,event_type) VALUES(event_id,target_order,event_type) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN; END IF;
 PERFORM 1 FROM clubs WHERE id=purchase.club_id FOR UPDATE;
 IF event_type IN ('refunded','disputed') THEN
  UPDATE checkout_orders SET status=event_type WHERE id=target_order;
  UPDATE club_theme_licenses SET revoked_at=now() WHERE order_id=target_order;
  UPDATE club_boosts SET revoked_at=now() WHERE order_id=target_order;
  -- A delayed event for an OLD purchase must not disable a subsequently reacquired theme.
  UPDATE club_settings SET active_theme='original' WHERE club_id=purchase.club_id AND active_theme=purchase.theme_id
   AND NOT EXISTS(SELECT 1 FROM club_theme_licenses l WHERE l.club_id=purchase.club_id AND l.theme_id=purchase.theme_id AND l.revoked_at IS NULL);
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
GRANT EXECUTE ON FUNCTION public.fulfill_order(text,uuid,text,integer) TO service_role;
COMMIT;

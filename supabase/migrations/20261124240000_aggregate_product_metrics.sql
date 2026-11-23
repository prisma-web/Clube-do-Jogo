BEGIN;
CREATE TABLE public.product_daily_metrics(
 day date NOT NULL,event text NOT NULL CHECK(event IN ('account_created','club_created','member_joined','vote_cast','purchase_paid')),
 count bigint NOT NULL DEFAULT 0 CHECK(count>=0),PRIMARY KEY(day,event)
);
REVOKE ALL ON public.product_daily_metrics FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.product_daily_metrics TO service_role;
CREATE FUNCTION public.count_product_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE metric text=TG_ARGV[0];
BEGIN
 IF TG_TABLE_NAME='club_memberships' THEN
  IF NEW.status<>'active' THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.status='active' THEN RETURN NEW; END IF;
 END IF;
 IF TG_TABLE_NAME='checkout_orders' THEN
  IF NEW.status<>'paid' OR OLD.status='paid' THEN RETURN NEW; END IF;
 END IF;
 INSERT INTO product_daily_metrics(day,event,count) VALUES((now() AT TIME ZONE 'UTC')::date,metric,1)
 ON CONFLICT(day,event) DO UPDATE SET count=product_daily_metrics.count+1;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.count_product_event() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER metric_account_created AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.count_product_event('account_created');
CREATE TRIGGER metric_club_created AFTER INSERT ON public.clubs FOR EACH ROW EXECUTE FUNCTION public.count_product_event('club_created');
CREATE TRIGGER metric_member_joined AFTER INSERT OR UPDATE OF status ON public.club_memberships FOR EACH ROW EXECUTE FUNCTION public.count_product_event('member_joined');
CREATE TRIGGER metric_vote_cast AFTER INSERT ON public.votes FOR EACH ROW EXECUTE FUNCTION public.count_product_event('vote_cast');
CREATE TRIGGER metric_purchase_paid AFTER UPDATE OF status ON public.checkout_orders FOR EACH ROW EXECUTE FUNCTION public.count_product_event('purchase_paid');
COMMIT;

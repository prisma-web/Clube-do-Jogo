BEGIN;

UPDATE public.club_meetings m
SET cycle_id = next_cycle.id, awaiting_next_cycle = false, updated_at = now()
FROM public.club_cycles old_cycle, public.club_cycles next_cycle
WHERE m.id = 'ee5bfde3-e355-4988-984e-74a73bc8e0c7' AND m.status NOT IN ('cancelled', 'done')
  AND old_cycle.club_id = m.club_id AND old_cycle.month = '2026-11' AND m.cycle_id = old_cycle.id
  AND next_cycle.club_id = m.club_id AND next_cycle.month = '2026-12' AND next_cycle.status = 'active';

COMMIT;

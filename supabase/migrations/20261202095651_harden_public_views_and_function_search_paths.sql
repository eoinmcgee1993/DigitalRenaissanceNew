-- Harden internal views and the ClearMark timestamp trigger.
-- The two shared generic functions are restored by the immediately following
-- migration to preserve the LEXIS boundary.

ALTER VIEW public.aeo_report_summary SET (security_invoker = true);
ALTER VIEW public.dr_kdp_portfolio SET (security_invoker = true);

CREATE OR REPLACE FUNCTION public.clearmark_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_mission_funding(mission_id uuid, amount numeric)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  UPDATE public.missions AS m
  SET current_raised = m.current_raised + increment_mission_funding.amount,
      status = CASE
        WHEN m.current_raised + increment_mission_funding.amount >= m.target_amount THEN 'completed'
        ELSE m.status
      END,
      updated_at = pg_catalog.now()
  WHERE m.id = increment_mission_funding.mission_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

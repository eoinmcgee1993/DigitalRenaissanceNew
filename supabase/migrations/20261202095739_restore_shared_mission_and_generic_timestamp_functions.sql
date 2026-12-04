-- Restore the two shared generic functions to their pre-audit definitions.
-- They may be used by out-of-scope applications, including LEXIS. No functional
-- changes to those application paths are intended by this audit.

CREATE OR REPLACE FUNCTION public.increment_mission_funding(mission_id uuid, amount numeric)
RETURNS void
LANGUAGE plpgsql
AS $function$
begin
  update missions
  set current_raised = current_raised + amount,
      status = case
        when current_raised + amount >= target_amount then 'completed'
        else status
      end,
      updated_at = now()
  where id = mission_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

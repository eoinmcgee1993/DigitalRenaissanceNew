-- Restrict internal DR functions and private reporting views.
-- Also restore the scheduled forge using a Vault-managed internal token.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM vault.secrets WHERE name = 'dr_engine_forge_secret'
  ) THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'dr_engine_forge_secret',
      'Internal shared token for scheduled Digital Renaissance content generation',
      NULL
    );
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.dr_get_forge_secret()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT ds.decrypted_secret
  FROM vault.decrypted_secrets AS ds
  WHERE ds.name = 'dr_engine_forge_secret'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.dr_get_forge_secret() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dr_get_forge_secret() TO service_role;

CREATE OR REPLACE FUNCTION public.dr_trigger_forge()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'vault'
AS $$
DECLARE
  forge_url text := 'https://ohcclvcjdbftlnyrrzvt.supabase.co/functions/v1/dr-daily-forge';
  forge_token text;
  request_id bigint;
BEGIN
  SELECT decrypted_secret INTO forge_token
  FROM vault.decrypted_secrets
  WHERE name = 'dr_engine_forge_secret';

  IF forge_token IS NULL THEN
    RAISE NOTICE 'Skipping forge: dr_engine_forge_secret not set in Vault';
    RETURN;
  END IF;

  SELECT net.http_post(
    url := forge_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-dr-forge-token', forge_token
    ),
    body := '{}'::jsonb
  ) INTO request_id;

  RAISE NOTICE 'DR Forge triggered, request_id=%', request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.dr_trigger_forge() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.dr_reweight_chunks() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.dr_pick_next_chunk() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dr_pick_next_chunk() TO service_role;
REVOKE ALL ON FUNCTION public.quartet_handle_new_user() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON TABLE public.aeo_report_summary FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.aeo_report_summary TO service_role;
REVOKE ALL ON TABLE public.dr_kdp_portfolio FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.dr_kdp_portfolio TO service_role;

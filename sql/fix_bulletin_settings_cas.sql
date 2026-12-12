-- Compare and swap the full document in the request body; no oversized URL.
-- Only the trusted server role may execute this function.
CREATE OR REPLACE FUNCTION public.compare_and_swap_institution_settings(
  p_institution_id uuid, p_expected jsonb, p_next jsonb
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF p_next IS NULL OR pg_catalog.jsonb_typeof(p_next) <> 'object' THEN
    RAISE EXCEPTION 'invalid settings document';
  END IF;
  UPDATE public.institutions
     SET settings_json = p_next
   WHERE id = p_institution_id
     AND settings_json IS NOT DISTINCT FROM p_expected;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.compare_and_swap_institution_settings(uuid,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compare_and_swap_institution_settings(uuid,jsonb,jsonb) TO service_role;

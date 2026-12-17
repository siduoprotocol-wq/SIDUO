-- Harden SECURITY DEFINER wallet RPCs already present in the project.
-- Apply only to a reviewed development database before production rollout.

ALTER FUNCTION public.issue_wallet_challenge(text, text, text, timestamptz)
  SET search_path = pg_catalog, public;

ALTER FUNCTION public.consume_wallet_challenge(text, text)
  SET search_path = pg_catalog, public;

REVOKE ALL ON FUNCTION public.issue_wallet_challenge(text, text, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_wallet_challenge(text, text, text, timestamptz)
  TO service_role;

REVOKE ALL ON FUNCTION public.consume_wallet_challenge(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_wallet_challenge(text, text)
  TO service_role;

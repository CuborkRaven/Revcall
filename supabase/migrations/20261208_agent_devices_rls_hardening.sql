-- Migration: harden RLS on agent_devices.
-- Before: anon/authenticated could INSERT/UPDATE/DELETE any device row with the public
-- anon key (which ships in the browser bundle), so anyone could fake or hide device status.
-- After: browsers may only read (dashboard list + realtime). All writes go through the
-- server API (/api/agent-heartbeat, /api/cron/check-agents), which must use
-- SUPABASE_SERVICE_ROLE_KEY — the service role bypasses RLS.
--
-- Deploy order: set SUPABASE_SERVICE_ROLE_KEY on the server FIRST, then apply this script
-- in the Supabase SQL Editor. Otherwise heartbeats will start failing with RLS errors.

ALTER TABLE public.agent_devices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS agent_devices_access_policy ON public.agent_devices;
DROP POLICY IF EXISTS agent_devices_read_policy ON public.agent_devices;

CREATE POLICY agent_devices_read_policy
  ON public.agent_devices
  FOR SELECT
  TO anon, authenticated
  USING (true);

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.agent_devices FROM anon, authenticated;

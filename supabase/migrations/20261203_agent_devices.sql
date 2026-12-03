-- Migration: Anti-Sabotage Android Agent Device Monitoring & Heartbeat Watchdog
-- Apply this script in the Supabase SQL Editor for the RevCall project.

CREATE TABLE IF NOT EXISTS public.agent_devices (
  device_id text PRIMARY KEY,
  company_name text NOT NULL,
  manager_name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'stopped_by_password', 'offline_alert')),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  alert_sent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_devices_company
  ON public.agent_devices (company_name, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_devices_watchdog
  ON public.agent_devices (status, alert_sent, last_seen_at);

ALTER TABLE public.agent_devices ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'agent_devices'
      AND policyname = 'agent_devices_access_policy'
  ) THEN
    CREATE POLICY agent_devices_access_policy
      ON public.agent_devices
      FOR ALL
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_devices;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

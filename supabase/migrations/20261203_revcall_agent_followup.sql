-- Migration: RevCall Android Agent Extended Fields, Manager/Branch Analytics & Follow-Up Tracking
-- Apply this script in the Supabase SQL Editor for the RevCall project.

ALTER TABLE public.calls
  ADD COLUMN IF NOT EXISTS phone_number text,
  ADD COLUMN IF NOT EXISTS contact_name text,
  ADD COLUMN IF NOT EXISTS manager_name text,
  ADD COLUMN IF NOT EXISTS is_business_call boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_lost_revenue boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS follow_up_message text,
  ADD COLUMN IF NOT EXISTS follow_up_done boolean DEFAULT false;

-- Backfill phone_number, is_lost_revenue, and follow_up_done on existing rows
UPDATE public.calls
SET
  phone_number = COALESCE(phone_number, phone),
  is_business_call = COALESCE(is_business_call, true),
  is_lost_revenue = COALESCE(
    is_lost_revenue,
    (COALESCE(is_booked, false) = false AND COALESCE(lost_revenue, 0) > 0)
  ),
  follow_up_done = COALESCE(follow_up_done, false)
WHERE
  phone_number IS NULL
  OR is_business_call IS NULL
  OR is_lost_revenue IS NULL
  OR follow_up_done IS NULL;

-- Helpful index for morning daily digest queries and branch analytics
CREATE INDEX IF NOT EXISTS idx_calls_digest_lookup
  ON public.calls (created_at DESC, company_name, is_lost_revenue, follow_up_done);

CREATE INDEX IF NOT EXISTS idx_calls_manager_name
  ON public.calls (company_name, manager_name);

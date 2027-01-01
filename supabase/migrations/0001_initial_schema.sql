-- The Reader's Compass — Long After the Bridge (The Midnight Quill)
-- Strict privacy-by-design schema:
--   * `responses` stores anonymous survey answers only (NO email, IP, name, or user ID).
--   * `subscribers` stores optional release-update opt-ins in a completely isolated table
--     with NO foreign key or join column referencing `responses`.
--   * RLS is enabled on both tables with zero public policies and direct access revoked
--     from `anon` and `authenticated`, so only the server backend can read or write data.

CREATE TABLE IF NOT EXISTS public.responses (
  response_id TEXT PRIMARY KEY,
  exposure_group TEXT NOT NULL CHECK (exposure_group IN ('A', 'B', 'C')),
  included_in_primary BOOLEAN NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL,
  duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  answers_json JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_responses_group
  ON public.responses (exposure_group);

CREATE INDEX IF NOT EXISTS idx_responses_submitted_at
  ON public.responses (submitted_at DESC);

CREATE TABLE IF NOT EXISTS public.subscribers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  saved_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE public.responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscribers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.responses FROM anon, authenticated;
REVOKE ALL ON TABLE public.subscribers FROM anon, authenticated;

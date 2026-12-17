CREATE TABLE IF NOT EXISTS public.alert_outbox (
  request_id uuid PRIMARY KEY REFERENCES public.service_requests(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  delivered_at timestamptz,
  last_error text
);
ALTER TABLE public.alert_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.alert_outbox FROM anon, authenticated;
GRANT ALL ON public.alert_outbox TO service_role;

CREATE OR REPLACE FUNCTION public.claim_alerts(p_request_id uuid DEFAULT NULL)
RETURNS SETOF public.alert_outbox LANGUAGE sql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
  UPDATE public.alert_outbox a SET lease_until = now() + interval '90 seconds', attempts = a.attempts + 1
  WHERE a.request_id IN (
    SELECT q.request_id FROM public.alert_outbox q
    WHERE q.delivered_at IS NULL AND q.attempts < 8 AND q.next_attempt_at <= now()
      AND (q.lease_until IS NULL OR q.lease_until < now())
      AND (p_request_id IS NULL OR q.request_id = p_request_id)
    ORDER BY q.next_attempt_at LIMIT 5 FOR UPDATE SKIP LOCKED
  ) RETURNING a.*;
$$;
REVOKE ALL ON FUNCTION public.claim_alerts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_alerts(uuid) TO service_role;

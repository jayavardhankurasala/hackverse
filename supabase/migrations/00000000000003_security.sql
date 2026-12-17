-- Prevent users from promoting themselves through the Supabase API.
CREATE OR REPLACE FUNCTION public.guard_profile_privileges() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') OR auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.role <> 'STUDENT' OR NEW.department_id IS NOT NULL THEN
      RAISE EXCEPTION 'Privileged profiles must be provisioned by an administrator';
    END IF;
  ELSIF NEW.role IS DISTINCT FROM OLD.role OR NEW.department_id IS DISTINCT FROM OLD.department_id
    OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Profile privileges cannot be changed by users';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_profile_privileges ON public.profiles;
CREATE TRIGGER guard_profile_privileges BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileges();

DROP POLICY IF EXISTS "Users can insert notifications" ON public.notifications;
CREATE POLICY "Authorized request participants can notify" ON public.notifications
FOR INSERT WITH CHECK (
  auth.is_admin() OR EXISTS (
    SELECT 1 FROM public.service_requests r WHERE r.id = request_id
    AND (r.created_by = auth.uid() OR r.assigned_to = auth.uid())
    AND (notifications.user_id = r.created_by OR notifications.user_id = r.assigned_to)
  )
);
DROP POLICY IF EXISTS "Users can mark own notifications read" ON public.notifications;
CREATE POLICY "Users can mark own notifications read" ON public.notifications
FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Enforce ticket transitions even when clients call the database directly.
CREATE OR REPLACE FUNCTION public.guard_request_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') OR auth.role() = 'service_role' OR auth.is_admin() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.created_by <> auth.uid() OR NEW.status <> 'SUBMITTED' OR NEW.assigned_to IS NOT NULL THEN
      RAISE EXCEPTION 'Invalid initial request state';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT auth.is_staff() OR OLD.assigned_to IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only assigned staff may update requests';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['status','updated_at','resolved_at','resolution_note','resolution_attachment_url'])
    IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','updated_at','resolved_at','resolution_note','resolution_attachment_url']) THEN
    RAISE EXCEPTION 'Staff cannot edit request details';
  END IF;
  IF NOT ((OLD.status = 'ASSIGNED' AND NEW.status IN ('IN_PROGRESS','RESOLVED'))
      OR (OLD.status = 'IN_PROGRESS' AND NEW.status = 'RESOLVED')) THEN
    RAISE EXCEPTION 'Invalid status transition';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_request_changes ON public.service_requests;
CREATE TRIGGER guard_request_changes BEFORE INSERT OR UPDATE ON public.service_requests
FOR EACH ROW EXECUTE FUNCTION public.guard_request_changes();

-- Atomic ticket allocation. Only the server service role may call this function.
CREATE TABLE IF NOT EXISTS public.ticket_counters (
  counter_date text PRIMARY KEY,
  current_val integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ticket_counters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service_role and authenticated access to ticket_counters" ON public.ticket_counters;
INSERT INTO public.ticket_counters (counter_date, current_val)
SELECT split_part(ticket_number, '-', 1), max(split_part(ticket_number, '-', 2)::integer)
FROM public.service_requests
WHERE ticket_number ~ '^[0-9]{8}-[0-9]{1,9}$'
GROUP BY split_part(ticket_number, '-', 1)
ON CONFLICT (counter_date) DO UPDATE SET current_val = greatest(ticket_counters.current_val, excluded.current_val);
CREATE OR REPLACE FUNCTION public.get_next_ticket_number(p_date_prefix text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer;
BEGIN
  IF p_date_prefix !~ '^[0-9]{8}$' THEN RAISE EXCEPTION 'Invalid date prefix'; END IF;
  INSERT INTO public.ticket_counters(counter_date,current_val) VALUES (p_date_prefix,1)
  ON CONFLICT (counter_date) DO UPDATE SET current_val = ticket_counters.current_val + 1, updated_at = now()
  RETURNING current_val INTO n;
  RETURN p_date_prefix || '-' || n;
END;
$$;
REVOKE ALL ON FUNCTION public.get_next_ticket_number(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_next_ticket_number(text) TO service_role;

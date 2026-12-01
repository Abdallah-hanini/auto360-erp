-- Fix: the guard that keeps tax and labour rates in effect from being removed compared the rate's
-- start with the database's UTC date (CURRENT_DATE). Between midnight and 03:00 in Qatar (UTC+3)
-- a rate that started "today" locally still counted as future and could be deleted directly in the
-- database. "Today" is now the company's own date in its time zone, as in the API.
-- Replaces one function; no table or data is changed.
CREATE OR REPLACE FUNCTION platform.guard_dated_rate() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  local_today date;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'dated_rate_immutable' USING ERRCODE = 'restrict_violation';
  END IF;
  SELECT (now() AT TIME ZONE c.timezone)::date INTO local_today
    FROM org.company c WHERE c.id = OLD.company_id;
  -- An unknown company cannot happen (foreign key); fall back to the later of the two dates.
  IF OLD.effective_from <= COALESCE(local_today, CURRENT_DATE + 1) THEN
    RAISE EXCEPTION 'dated_rate_in_effect' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END;
$$;

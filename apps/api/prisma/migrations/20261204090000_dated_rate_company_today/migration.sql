-- "Today" for dated rates is the owning company's calendar date, as the API decides it
-- (localTime(now, company.timezone)), not the database session's date. With CURRENT_DATE
-- (UTC) a rate effective today in Asia/Qatar (UTC+3) still looked like a future rate between
-- 21:00 and 24:00 UTC, so the guard let it be deleted.
-- Used by accounting.tax_rate and workshop.labour_rate; both carry company_id (NOT NULL, FK to
-- org.company, whose timezone is NOT NULL). Error codes and messages are unchanged.
CREATE OR REPLACE FUNCTION platform.guard_dated_rate() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  company_today DATE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'dated_rate_immutable' USING ERRCODE = 'restrict_violation';
  END IF;
  SELECT (now() AT TIME ZONE c.timezone)::date INTO company_today
    FROM org.company c WHERE c.id = OLD.company_id;
  -- Fail closed: a rate whose company cannot be found is treated as in effect.
  IF company_today IS NULL OR OLD.effective_from <= company_today THEN
    RAISE EXCEPTION 'dated_rate_in_effect' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN OLD;
END;
$$;

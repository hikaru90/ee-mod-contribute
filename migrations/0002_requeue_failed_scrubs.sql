-- A long wish could not be shared (owner 2026-12-21): the scrub's summary went over the wire's 500
-- characters three times, the row was marked failed and never tried again. The scrub now sends a
-- refused answer back with its length and is asked for well under the limit (share/scrub.ts), so the
-- rows that failed before any scrub was saved (summary IS NULL: a refusal by the central board comes
-- after the scrub and keeps its summary) go back to pending once, due now. Data only; the previous
-- release reads the same columns.
UPDATE "contribute_outbox"
SET "state" = 'pending', "attempts" = 0, "next_attempt_at" = now(), "last_error" = NULL, "updated_at" = now()
WHERE "state" = 'failed' AND "summary" IS NULL;

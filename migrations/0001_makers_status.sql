-- Make a wish's first own migration (its tables were made by core migrations 0121 and 0136 and adopted
-- into mod_contribute by the host before this runs). The makers' status comes back from the central
-- board (GET /api/hub/contributions, share/pull.ts): the release a wish shipped in ("Shipped in
-- v0.5.90"), the makers' note, and when the makers set it (a newer makers' change is applied once; a
-- local status change after it stays). Separate from "note", which is the company's own makers'
-- (owner/admin) note. Add-only: the previous release runs against this schema during blue/green and
-- after a rollback; it ignores the new columns.
ALTER TABLE "contributions" ADD COLUMN IF NOT EXISTS "makers_version" text CONSTRAINT "contributions_makers_version_check" CHECK ("makers_version" IS NULL OR length("makers_version") BETWEEN 1 AND 64);
--> statement-breakpoint
ALTER TABLE "contributions" ADD COLUMN IF NOT EXISTS "makers_note" text CONSTRAINT "contributions_makers_note_check" CHECK ("makers_note" IS NULL OR length("makers_note") BETWEEN 1 AND 1000);
--> statement-breakpoint
ALTER TABLE "contributions" ADD COLUMN IF NOT EXISTS "makers_updated_at" timestamp with time zone;

-- Reverses drizzle/0003_giornate_finestre.sql. Drops only objects added by the up migration.
-- Apply manually; drizzle-kit migrate does not run down files.

ALTER TABLE "matches" DROP CONSTRAINT IF EXISTS "matches_window_id_matchday_windows_id_fk";
ALTER TABLE "matches" DROP CONSTRAINT IF EXISTS "matches_matchday_id_matchdays_id_fk";
ALTER TABLE "matchday_awards" DROP CONSTRAINT IF EXISTS "matchday_awards_matchday_id_matchdays_id_fk";

DROP INDEX IF EXISTS "matches_window_idx";
DROP INDEX IF EXISTS "matches_matchday_idx";
DROP INDEX IF EXISTS "matchday_awards_matchday_idx";
DROP INDEX IF EXISTS "competitions_edition_id_idx";

ALTER TABLE "matches" DROP COLUMN IF EXISTS "version";
ALTER TABLE "matches" DROP COLUMN IF EXISTS "window_id";
ALTER TABLE "matches" DROP COLUMN IF EXISTS "matchday_id";
ALTER TABLE "matchday_awards" DROP COLUMN IF EXISTS "matchday_id";
ALTER TABLE "competitions" DROP COLUMN IF EXISTS "edition_id";

DROP TABLE IF EXISTS "s2s_nonces";
DROP TABLE IF EXISTS "s2s_inbox";
DROP TABLE IF EXISTS "matchday_windows";
DROP TABLE IF EXISTS "matchdays";
DROP TABLE IF EXISTS "integration_outbox";

DROP TYPE IF EXISTS "public"."matchday_window_status";
DROP TYPE IF EXISTS "public"."matchday_status";
DROP TYPE IF EXISTS "public"."matchday_dispatch_state";
DROP TYPE IF EXISTS "public"."matchday_access_policy";
DROP TYPE IF EXISTS "public"."integration_target";
DROP TYPE IF EXISTS "public"."integration_outbox_status";

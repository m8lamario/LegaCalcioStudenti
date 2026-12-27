CREATE TYPE "public"."integration_outbox_status" AS ENUM('pending', 'sending', 'sent', 'failed', 'dead', 'skipped_disabled', 'superseded');--> statement-breakpoint
CREATE TYPE "public"."integration_target" AS ENUM('lcs_pass', 'leonessa_app');--> statement-breakpoint
CREATE TYPE "public"."matchday_access_policy" AS ENUM('group_free', 'knockout_paid');--> statement-breakpoint
CREATE TYPE "public"."matchday_dispatch_state" AS ENUM('never', 'dispatched');--> statement-breakpoint
CREATE TYPE "public"."matchday_status" AS ENUM('draft', 'scheduled', 'active', 'closed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."matchday_window_status" AS ENUM('draft', 'scheduled', 'open', 'closed', 'cancelled');--> statement-breakpoint
CREATE TABLE "integration_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target" "integration_target" NOT NULL,
	"kind" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"source_version" integer,
	"idempotency_key" text NOT NULL,
	"payload" text NOT NULL,
	"status" "integration_outbox_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error_code" text,
	"last_error_detail" text,
	"next_attempt_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "matchday_windows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"matchday_id" uuid NOT NULL,
	"venue_id" uuid NOT NULL,
	"date" date NOT NULL,
	"gate_opens_at" timestamp with time zone NOT NULL,
	"gate_closes_at" timestamp with time zone NOT NULL,
	"staff_check_in_from" timestamp with time zone NOT NULL,
	"staff_check_in_until" timestamp with time zone NOT NULL,
	"status" "matchday_window_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "matchday_windows_gate_order" CHECK ("matchday_windows"."gate_opens_at" < "matchday_windows"."gate_closes_at"),
	CONSTRAINT "matchday_windows_staff_order" CHECK ("matchday_windows"."staff_check_in_from" < "matchday_windows"."staff_check_in_until")
);
--> statement-breakpoint
CREATE TABLE "matchdays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"phase_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"label" text NOT NULL,
	"access_policy" "matchday_access_policy" NOT NULL,
	"status" "matchday_status" DEFAULT 'draft' NOT NULL,
	"source_version" integer DEFAULT 1 NOT NULL,
	"dispatch_state" "matchday_dispatch_state" DEFAULT 'never' NOT NULL,
	"sent_edition_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "s2s_inbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"service_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"response_code" integer NOT NULL,
	"response_body" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "s2s_nonces" (
	"nonce" text PRIMARY KEY NOT NULL,
	"service_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "edition_id" text;--> statement-breakpoint
ALTER TABLE "matchday_awards" ADD COLUMN "matchday_id" uuid;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "matchday_id" uuid;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "window_id" uuid;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "matchday_windows" ADD CONSTRAINT "matchday_windows_matchday_id_matchdays_id_fk" FOREIGN KEY ("matchday_id") REFERENCES "public"."matchdays"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matchday_windows" ADD CONSTRAINT "matchday_windows_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matchdays" ADD CONSTRAINT "matchdays_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matchdays" ADD CONSTRAINT "matchdays_phase_id_phases_id_fk" FOREIGN KEY ("phase_id") REFERENCES "public"."phases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "integration_outbox_idempotency_idx" ON "integration_outbox" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "integration_outbox_status_attempt_idx" ON "integration_outbox" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "integration_outbox_target_aggregate_idx" ON "integration_outbox" USING btree ("target","aggregate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "matchday_windows_slot_idx" ON "matchday_windows" USING btree ("matchday_id","venue_id","gate_opens_at");--> statement-breakpoint
CREATE INDEX "matchday_windows_matchday_idx" ON "matchday_windows" USING btree ("matchday_id");--> statement-breakpoint
CREATE INDEX "matchday_windows_venue_date_idx" ON "matchday_windows" USING btree ("venue_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "matchdays_phase_number_idx" ON "matchdays" USING btree ("phase_id","number");--> statement-breakpoint
CREATE INDEX "matchdays_competition_idx" ON "matchdays" USING btree ("competition_id");--> statement-breakpoint
CREATE INDEX "matchdays_phase_idx" ON "matchdays" USING btree ("phase_id");--> statement-breakpoint
CREATE INDEX "matchdays_status_idx" ON "matchdays" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "s2s_inbox_service_key_idx" ON "s2s_inbox" USING btree ("service_id","idempotency_key");--> statement-breakpoint
ALTER TABLE "matchday_awards" ADD CONSTRAINT "matchday_awards_matchday_id_matchdays_id_fk" FOREIGN KEY ("matchday_id") REFERENCES "public"."matchdays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_matchday_id_matchdays_id_fk" FOREIGN KEY ("matchday_id") REFERENCES "public"."matchdays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_window_id_matchday_windows_id_fk" FOREIGN KEY ("window_id") REFERENCES "public"."matchday_windows"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "competitions_edition_id_idx" ON "competitions" USING btree ("edition_id") WHERE "competitions"."edition_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "matchday_awards_matchday_idx" ON "matchday_awards" USING btree ("matchday_id") WHERE "matchday_awards"."matchday_id" is not null;--> statement-breakpoint
CREATE INDEX "matches_matchday_idx" ON "matches" USING btree ("matchday_id");--> statement-breakpoint
CREATE INDEX "matches_window_idx" ON "matches" USING btree ("window_id");--> statement-breakpoint
WITH groups AS (
	SELECT
		m.competition_id,
		m.phase_id,
		m.round_number,
		COALESCE(m.round_label, '') AS round_label,
		COUNT(*)::int AS match_count,
		BOOL_AND(m.status = 'finished') AS all_finished,
		BOOL_OR(m.status = 'live') AS any_live,
		MIN(NULLIF(m.round_label, '')) AS label_sample
	FROM matches m
	WHERE m.phase_id IS NOT NULL
		AND m.round_number IS NOT NULL
	GROUP BY m.competition_id, m.phase_id, m.round_number, COALESCE(m.round_label, '')
), ranked AS (
	SELECT
		g.*,
		ROW_NUMBER() OVER (
			PARTITION BY g.phase_id, g.round_number
			ORDER BY g.match_count DESC, g.round_label ASC
		) AS rn
	FROM groups g
)
INSERT INTO matchdays (
	competition_id,
	phase_id,
	number,
	label,
	access_policy,
	status,
	source_version,
	dispatch_state
)
SELECT
	r.competition_id,
	r.phase_id,
	r.round_number,
	COALESCE(NULLIF(r.label_sample, ''), 'Giornata ' || r.round_number),
	CASE
		WHEN p.kind = 'knockout' THEN 'knockout_paid'::matchday_access_policy
		ELSE 'group_free'::matchday_access_policy
	END,
	CASE
		WHEN r.all_finished THEN 'closed'::matchday_status
		WHEN r.any_live THEN 'active'::matchday_status
		ELSE 'scheduled'::matchday_status
	END,
	1,
	'never'::matchday_dispatch_state
FROM ranked r
INNER JOIN phases p ON p.id = r.phase_id
WHERE r.rn = 1;--> statement-breakpoint
UPDATE matches m
SET
	matchday_id = md.id,
	round_label = COALESCE(NULLIF(m.round_label, ''), md.label),
	round_number = COALESCE(m.round_number, md.number)
FROM matchdays md
WHERE m.phase_id = md.phase_id
	AND m.round_number = md.number
	AND COALESCE(NULLIF(m.round_label, ''), md.label) = md.label
	AND m.matchday_id IS NULL;--> statement-breakpoint
WITH candidates AS (
	SELECT
		a.id AS award_id,
		md.id AS matchday_id,
		COUNT(*) OVER (PARTITION BY md.id) AS awards_for_matchday,
		COUNT(*) OVER (PARTITION BY a.id) AS matchdays_for_award
	FROM matchday_awards a
	INNER JOIN matchdays md ON md.competition_id = a.competition_id
		AND (a.round_label = md.label OR a.round_label = 'Giornata ' || md.number)
)
UPDATE matchday_awards a
SET matchday_id = c.matchday_id
FROM candidates c
WHERE a.id = c.award_id
	AND c.awards_for_matchday = 1
	AND c.matchdays_for_award = 1;--> statement-breakpoint
DO $$
DECLARE
	collision_count integer;
	unnumbered_count integer;
BEGIN
	SELECT COUNT(*) INTO collision_count
	FROM (
		SELECT phase_id, round_number
		FROM matches
		WHERE phase_id IS NOT NULL AND round_number IS NOT NULL
		GROUP BY phase_id, round_number
		HAVING COUNT(DISTINCT COALESCE(round_label, '')) > 1
	) collisions;

	SELECT COUNT(*) INTO unnumbered_count
	FROM matches
	WHERE phase_id IS NOT NULL AND round_number IS NULL;

	IF collision_count > 0 THEN
		RAISE NOTICE 'Backfill giornate: % gruppi in collisione di numero lasciati da assegnare', collision_count;
	END IF;
	IF unnumbered_count > 0 THEN
		RAISE NOTICE 'Backfill giornate: % partite senza round_number lasciate da assegnare', unnumbered_count;
	END IF;
END $$;
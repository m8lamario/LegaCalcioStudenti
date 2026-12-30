CREATE TABLE IF NOT EXISTS "ecosystem_event_cursors" (
	"scope" text NOT NULL,
	"scope_id" text NOT NULL,
	"last_source_version" integer DEFAULT 0 NOT NULL,
	"erased" boolean DEFAULT false NOT NULL,
	"cache_invalidated_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ecosystem_event_cursors_scope_scope_id_pk" PRIMARY KEY("scope","scope_id"),
	CONSTRAINT "ecosystem_event_cursors_scope" CHECK ("ecosystem_event_cursors"."scope" in ('registration', 'user'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "imported_staff" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"team_id" uuid,
	"edition_id" text,
	"external_user_id" text,
	"esl_member_id" text,
	"registration_id" text,
	"display_name" text,
	"first_name" text,
	"last_name" text,
	"roster_role" text,
	"eligibility" text,
	"registration_status" text,
	"user_lifecycle" text,
	"visibility_hold" boolean DEFAULT true NOT NULL,
	"consent_full_surname" boolean DEFAULT false NOT NULL,
	"consent_photo" boolean DEFAULT false NOT NULL,
	"consent_public_profile" boolean DEFAULT false NOT NULL,
	"consent_stats" boolean DEFAULT false NOT NULL,
	"consent_channels" boolean DEFAULT false NOT NULL,
	"imported_at" timestamp with time zone,
	"import_acked_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"erased_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "leonessa_staff_actors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"leonessa_staff_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"label" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pending_blob_deletions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"blob_url" text NOT NULL,
	"pathname" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "player_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"email_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "player_account_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_account_id" uuid NOT NULL,
	"external_user_id" text NOT NULL,
	"edition_id" text,
	"status" text NOT NULL,
	"linked_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "player_login_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_account_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"status" "login_request_status" DEFAULT 'pending' NOT NULL,
	"ip" text,
	"expires_at" timestamp with time zone NOT NULL,
	"confirmed_at" timestamp with time zone,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "player_preferences" (
	"player_account_id" uuid PRIMARY KEY NOT NULL,
	"show_public_profile" boolean DEFAULT false NOT NULL,
	"show_stats" boolean DEFAULT false NOT NULL,
	"show_photo" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "player_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"player_account_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "roster_import_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"team_id" uuid,
	"edition_id" text,
	"external_team_id" text,
	"include_staff" boolean DEFAULT false NOT NULL,
	"status" text NOT NULL,
	"created_by" uuid,
	"error_summary" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "roster_import_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"registration_id" text,
	"player_id" uuid,
	"imported_staff_id" uuid,
	"display_name" text,
	"roster_role" text,
	"jersey_number" integer,
	"status" text NOT NULL,
	"reject_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "live_commands" ADD COLUMN IF NOT EXISTS "payload_hash" text;--> statement-breakpoint
ALTER TABLE "live_commands" ADD COLUMN IF NOT EXISTS "leonessa_staff_id" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "external_user_id" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "esl_member_id" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "registration_id" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "edition_id" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "first_name" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "last_name" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "display_name" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "roster_role" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "eligibility" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "registration_status" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "user_lifecycle" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "source_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "imported_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "import_acked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "erased_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "visibility_hold" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "consent_full_surname" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "consent_photo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "consent_public_profile" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "consent_stats" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "consent_channels" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "majority_state" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "photo_blob_url" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "photo_blob_pathname" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN IF NOT EXISTS "external_team_id" text;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "imported_staff" ADD CONSTRAINT "imported_staff_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "imported_staff" ADD CONSTRAINT "imported_staff_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "leonessa_staff_actors" ADD CONSTRAINT "leonessa_staff_actors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "leonessa_staff_actors" ADD CONSTRAINT "leonessa_staff_actors_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "player_account_links" ADD CONSTRAINT "player_account_links_player_account_id_player_accounts_id_fk" FOREIGN KEY ("player_account_id") REFERENCES "public"."player_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "player_login_requests" ADD CONSTRAINT "player_login_requests_player_account_id_player_accounts_id_fk" FOREIGN KEY ("player_account_id") REFERENCES "public"."player_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "player_preferences" ADD CONSTRAINT "player_preferences_player_account_id_player_accounts_id_fk" FOREIGN KEY ("player_account_id") REFERENCES "public"."player_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "player_sessions" ADD CONSTRAINT "player_sessions_player_account_id_player_accounts_id_fk" FOREIGN KEY ("player_account_id") REFERENCES "public"."player_accounts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "roster_import_items" ADD CONSTRAINT "roster_import_items_run_id_roster_import_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."roster_import_runs"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "roster_import_items" ADD CONSTRAINT "roster_import_items_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "roster_import_items" ADD CONSTRAINT "roster_import_items_imported_staff_id_imported_staff_id_fk" FOREIGN KEY ("imported_staff_id") REFERENCES "public"."imported_staff"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "roster_import_runs" ADD CONSTRAINT "roster_import_runs_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "roster_import_runs" ADD CONSTRAINT "roster_import_runs_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "roster_import_runs" ADD CONSTRAINT "roster_import_runs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "imported_staff_registration_id_idx" ON "imported_staff" USING btree ("registration_id") WHERE "imported_staff"."registration_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "imported_staff_competition_idx" ON "imported_staff" USING btree ("competition_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "imported_staff_team_idx" ON "imported_staff" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "imported_staff_external_user_id_idx" ON "imported_staff" USING btree ("external_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "imported_staff_edition_idx" ON "imported_staff" USING btree ("edition_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "leonessa_staff_actors_staff_id_idx" ON "leonessa_staff_actors" USING btree ("leonessa_staff_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "leonessa_staff_actors_user_active_idx" ON "leonessa_staff_actors" USING btree ("user_id") WHERE "leonessa_staff_actors"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "player_account_links_account_linked_idx" ON "player_account_links" USING btree ("player_account_id") WHERE "player_account_links"."status" = 'linked';--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "player_account_links_external_user_linked_idx" ON "player_account_links" USING btree ("external_user_id") WHERE "player_account_links"."status" = 'linked';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "player_account_links_account_idx" ON "player_account_links" USING btree ("player_account_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "player_account_links_external_user_idx" ON "player_account_links" USING btree ("external_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "player_accounts_email_idx" ON "player_accounts" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "player_login_requests_token_hash_idx" ON "player_login_requests" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "player_login_requests_account_idx" ON "player_login_requests" USING btree ("player_account_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "player_login_requests_email_idx" ON "player_login_requests" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "player_sessions_token_hash_idx" ON "player_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "player_sessions_account_idx" ON "player_sessions" USING btree ("player_account_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "roster_import_items_run_idx" ON "roster_import_items" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "roster_import_items_registration_idx" ON "roster_import_items" USING btree ("registration_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "roster_import_runs_competition_idx" ON "roster_import_runs" USING btree ("competition_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "roster_import_runs_team_idx" ON "roster_import_runs" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "players_external_user_id_idx" ON "players" USING btree ("external_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "players_registration_id_idx" ON "players" USING btree ("registration_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "players_edition_id_idx" ON "players" USING btree ("edition_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "players_team_registration_id_idx" ON "players" USING btree ("team_id","registration_id") WHERE "players"."registration_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "players_edition_external_user_id_idx" ON "players" USING btree ("edition_id","external_user_id") WHERE "players"."external_user_id" is not null and "players"."erased_at" is null and "players"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "teams_competition_external_team_id_idx" ON "teams" USING btree ("competition_id","external_team_id") WHERE "teams"."external_team_id" is not null;

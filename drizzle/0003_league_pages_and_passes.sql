CREATE TYPE "public"."pass_origin" AS ENUM('online', 'staff');--> statement-breakpoint
CREATE TYPE "public"."pass_status" AS ENUM('pending', 'active', 'revoked', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."ticket_phase" AS ENUM('gironi', 'playoff', 'ottavi', 'quarti', 'semi', 'finale');--> statement-breakpoint
ALTER TYPE "public"."post_kind" ADD VALUE 'notice';--> statement-breakpoint
CREATE TABLE "holder_login_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "holder_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pass_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"price_cents" integer NOT NULL,
	"sale_ends_on" date,
	"cap_price_cents" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "passes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"competition_id" uuid NOT NULL,
	"holder_name" text NOT NULL,
	"email" text NOT NULL,
	"status" "pass_status" DEFAULT 'pending' NOT NULL,
	"origin" "pass_origin" NOT NULL,
	"price_cents" integer,
	"stripe_session_id" text,
	"wallet_url" text,
	"issued_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"activated_at" timestamp with time zone,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ticket_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"day" date NOT NULL,
	"phase" "ticket_phase" DEFAULT 'gironi' NOT NULL,
	"price_cents" integer NOT NULL,
	"label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "competitions" ADD COLUMN "regulations_body" jsonb;--> statement-breakpoint
ALTER TABLE "pass_offers" ADD CONSTRAINT "pass_offers_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passes" ADD CONSTRAINT "passes_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passes" ADD CONSTRAINT "passes_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_days" ADD CONSTRAINT "ticket_days_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "holder_login_tokens_hash_idx" ON "holder_login_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "holder_sessions_hash_idx" ON "holder_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "pass_offers_competition_idx" ON "pass_offers" USING btree ("competition_id");--> statement-breakpoint
CREATE UNIQUE INDEX "passes_code_idx" ON "passes" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "passes_stripe_session_idx" ON "passes" USING btree ("stripe_session_id");--> statement-breakpoint
CREATE INDEX "passes_competition_idx" ON "passes" USING btree ("competition_id");--> statement-breakpoint
CREATE INDEX "passes_email_idx" ON "passes" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_days_competition_day_idx" ON "ticket_days" USING btree ("competition_id","day");--> statement-breakpoint
CREATE INDEX "ticket_days_competition_idx" ON "ticket_days" USING btree ("competition_id");--> statement-breakpoint
UPDATE "competitions" SET "regulations_url" = NULL WHERE "regulations_url" = '/terms';
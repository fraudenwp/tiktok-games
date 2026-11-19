CREATE TABLE "account_game_configs" (
	"account_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"config" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_game_configs_account_id_game_id_pk" PRIMARY KEY("account_id","game_id")
);
--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tiktok_username" text NOT NULL,
	"display_name" text DEFAULT '' NOT NULL,
	"overlay_token" text NOT NULL,
	"active_game_id" text DEFAULT 'futbol' NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"tiktok_enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_tiktok_username_unique" UNIQUE("tiktok_username"),
	CONSTRAINT "accounts_overlay_token_unique" UNIQUE("overlay_token")
);
--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "game_state_snapshots" (
	"account_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"game_version" integer NOT NULL,
	"state" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_state_snapshots_account_id_game_id_pk" PRIMARY KEY("account_id","game_id")
);
--> statement-breakpoint
CREATE TABLE "leaderboard_entries" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"scope" text NOT NULL,
	"period" text DEFAULT '' NOT NULL,
	"metric" text NOT NULL,
	"user_unique_id" text NOT NULL,
	"nickname" text DEFAULT '' NOT NULL,
	"avatar_url" text DEFAULT '' NOT NULL,
	"value" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone DEFAULT now() NOT NULL,
	"result" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account_game_configs" ADD CONSTRAINT "account_game_configs_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_state_snapshots" ADD CONSTRAINT "game_state_snapshots_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leaderboard_entries" ADD CONSTRAINT "leaderboard_entries_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "leaderboard_unique_idx" ON "leaderboard_entries" USING btree ("account_id","game_id","scope","period","metric","user_unique_id");--> statement-breakpoint
CREATE INDEX "leaderboard_top_idx" ON "leaderboard_entries" USING btree ("account_id","game_id","scope","period","metric","value" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "matches_account_game_ended_idx" ON "matches" USING btree ("account_id","game_id","ended_at" DESC NULLS LAST);
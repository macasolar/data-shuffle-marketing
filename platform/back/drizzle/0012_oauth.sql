CREATE TABLE "dsm_oauth_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"redirect_uris" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dsm_oauth_codes" (
	"code_hash" text PRIMARY KEY NOT NULL,
	"client_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"redirect_uri" text NOT NULL,
	"code_challenge" text NOT NULL,
	"company_ids" uuid[],
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dsm_oauth_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"refresh_hash" text NOT NULL,
	"api_key_id" uuid,
	"company_ids" uuid[],
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_oauth_connections_refresh_hash_unique" UNIQUE("refresh_hash")
);
--> statement-breakpoint
ALTER TABLE "dsm_oauth_codes" ADD CONSTRAINT "dsm_oauth_codes_client_id_dsm_oauth_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."dsm_oauth_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_oauth_codes" ADD CONSTRAINT "dsm_oauth_codes_user_id_dsm_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."dsm_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_oauth_connections" ADD CONSTRAINT "dsm_oauth_connections_client_id_dsm_oauth_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."dsm_oauth_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_oauth_connections" ADD CONSTRAINT "dsm_oauth_connections_user_id_dsm_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."dsm_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_oauth_connections" ADD CONSTRAINT "dsm_oauth_connections_api_key_id_dsm_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."dsm_api_keys"("id") ON DELETE set null ON UPDATE no action;
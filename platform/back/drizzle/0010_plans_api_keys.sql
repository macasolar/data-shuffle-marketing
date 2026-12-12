CREATE TABLE "dsm_api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"scopes" text[] NOT NULL,
	"company_ids" uuid[],
	"last_used_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_api_keys_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "dsm_api_usage" (
	"key_id" uuid NOT NULL,
	"day" date NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "dsm_api_usage_key_id_day_pk" PRIMARY KEY("key_id","day")
);
--> statement-breakpoint
CREATE TABLE "dsm_plans" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"price_usd" numeric(10, 2) NOT NULL,
	"limits" jsonb NOT NULL,
	"sort" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dsm_subscriptions" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"plan_id" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"current_period_end" timestamp with time zone,
	"provider" text DEFAULT 'manual' NOT NULL,
	"provider_customer_id" text,
	"provider_subscription_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_subscriptions_status" CHECK ("dsm_subscriptions"."status" in ('active','trialing','past_due','canceled'))
);
--> statement-breakpoint
ALTER TABLE "dsm_api_keys" ADD CONSTRAINT "dsm_api_keys_user_id_dsm_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."dsm_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_api_usage" ADD CONSTRAINT "dsm_api_usage_key_id_dsm_api_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."dsm_api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_subscriptions" ADD CONSTRAINT "dsm_subscriptions_user_id_dsm_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."dsm_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_subscriptions" ADD CONSTRAINT "dsm_subscriptions_plan_id_dsm_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."dsm_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
INSERT INTO "dsm_plans" ("id", "name", "price_usd", "limits", "sort") VALUES
	('free', 'Gratis', 0, '{"maxCompanies":1,"maxPeople":1,"api":false,"mcp":false,"apiDailyRequests":0}', 0),
	('esencial', 'Esencial', 6, '{"maxCompanies":1,"maxPeople":2,"api":true,"mcp":true,"apiDailyRequests":1000}', 1),
	('pro', 'Pro', 15, '{"maxCompanies":3,"maxPeople":6,"api":true,"mcp":true,"apiDailyRequests":5000}', 2),
	('agencia', 'Agencia', 40, '{"maxCompanies":10,"maxPeople":null,"api":true,"mcp":true,"apiDailyRequests":20000}', 3)
ON CONFLICT ("id") DO NOTHING;

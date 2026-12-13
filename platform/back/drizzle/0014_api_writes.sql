-- Keys now belong to one company. The old ones (test keys, several companies or all) are revoked; OAuth access rows stay.
UPDATE "dsm_api_keys" SET "revoked_at" = now() WHERE "revoked_at" IS NULL AND "id" NOT IN (SELECT "api_key_id" FROM "dsm_oauth_connections" WHERE "api_key_id" IS NOT NULL);--> statement-breakpoint
CREATE TABLE "dsm_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"actor_label" text NOT NULL,
	"task_id" text NOT NULL,
	"field_id" text,
	"kind" text NOT NULL,
	"old_value" text,
	"new_value" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_at" timestamp with time zone,
	"undone_by" uuid,
	CONSTRAINT "dsm_changes_kind" CHECK ("dsm_changes"."kind" in ('value','status','note'))
);
--> statement-breakpoint
CREATE TABLE "dsm_idempotency" (
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"request_hash" text NOT NULL,
	"response" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_idempotency_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
ALTER TABLE "dsm_api_keys" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "dsm_api_keys" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "dsm_oauth_codes" ADD COLUMN "write" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "dsm_oauth_connections" ADD COLUMN "write" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "dsm_changes" ADD CONSTRAINT "dsm_changes_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_changes" ADD CONSTRAINT "dsm_changes_undone_by_dsm_users_id_fk" FOREIGN KEY ("undone_by") REFERENCES "public"."dsm_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_idempotency" ADD CONSTRAINT "dsm_idempotency_user_id_dsm_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."dsm_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dsm_changes_tenant_at" ON "dsm_changes" USING btree ("tenant_id","at");--> statement-breakpoint
ALTER TABLE "dsm_api_keys" ADD CONSTRAINT "dsm_api_keys_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_api_keys" ADD CONSTRAINT "dsm_api_keys_created_by_dsm_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."dsm_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_api_keys" DROP COLUMN "company_ids";--> statement-breakpoint
ALTER TABLE "dsm_oauth_codes" DROP COLUMN "company_ids";--> statement-breakpoint
ALTER TABLE "dsm_oauth_connections" DROP COLUMN "company_ids";
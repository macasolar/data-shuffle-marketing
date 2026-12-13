CREATE TABLE "dsm_webhooks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"url" text NOT NULL,
	"events" text[] NOT NULL,
	"secret" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"disabled_at" timestamp with time zone,
	"last_delivery_at" timestamp with time zone,
	"last_status" integer,
	"failures" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dsm_changes" DROP CONSTRAINT "dsm_changes_kind";--> statement-breakpoint
ALTER TABLE "dsm_webhooks" ADD CONSTRAINT "dsm_webhooks_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_webhooks" ADD CONSTRAINT "dsm_webhooks_created_by_dsm_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."dsm_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dsm_webhooks_tenant" ON "dsm_webhooks" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "dsm_changes" ADD CONSTRAINT "dsm_changes_kind" CHECK ("dsm_changes"."kind" in ('value','status','note','file','context'));
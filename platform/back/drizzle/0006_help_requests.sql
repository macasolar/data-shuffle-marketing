CREATE TABLE "dsm_help_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"note" text,
	"requested_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dsm_help_requests" ADD CONSTRAINT "dsm_help_requests_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_help_requests" ADD CONSTRAINT "dsm_help_requests_requested_by_dsm_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."dsm_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dsm_help_requests_created" ON "dsm_help_requests" USING btree ("created_at");
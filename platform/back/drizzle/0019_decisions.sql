CREATE TABLE "dsm_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'decided' NOT NULL,
	"created_by_type" text NOT NULL,
	"created_by_id" uuid NOT NULL,
	"created_by_label" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "dsm_decisions_status" CHECK ("dsm_decisions"."status" in ('decided','proposed','rejected')),
	CONSTRAINT "dsm_decisions_title" CHECK (char_length("dsm_decisions"."title") between 1 and 200),
	CONSTRAINT "dsm_decisions_body" CHECK (char_length("dsm_decisions"."body") <= 5000)
);
--> statement-breakpoint
ALTER TABLE "dsm_changes" DROP CONSTRAINT "dsm_changes_kind";--> statement-breakpoint
ALTER TABLE "dsm_decisions" ADD CONSTRAINT "dsm_decisions_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dsm_decisions_tenant_at" ON "dsm_decisions" USING btree ("tenant_id","at");--> statement-breakpoint
ALTER TABLE "dsm_changes" ADD CONSTRAINT "dsm_changes_kind" CHECK ("dsm_changes"."kind" in ('value','status','note','file','context','decision'));
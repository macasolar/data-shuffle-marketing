CREATE TABLE "dsm_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "dsm_versions_kind" CHECK ("dsm_versions"."kind" in ('manual','monthly','before_plan','before_ai_apply','before_restore'))
);
--> statement-breakpoint
ALTER TABLE "dsm_checklist_files" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "dsm_versions" ADD CONSTRAINT "dsm_versions_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_versions" ADD CONSTRAINT "dsm_versions_created_by_dsm_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."dsm_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dsm_versions_tenant_at" ON "dsm_versions" USING btree ("tenant_id","created_at");
--> statement-breakpoint
UPDATE "dsm_plans" SET "limits" = "limits" || '{"historyDays":30}'::jsonb WHERE "id" = 'free';--> statement-breakpoint
UPDATE "dsm_plans" SET "limits" = "limits" || '{"historyDays":365}'::jsonb WHERE "id" IN ('esencial', 'pro');--> statement-breakpoint
UPDATE "dsm_plans" SET "limits" = "limits" || '{"historyDays":null}'::jsonb WHERE "id" = 'agencia';

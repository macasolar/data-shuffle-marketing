CREATE TABLE "dsm_checklist_progress" (
	"tenant_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"note" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_checklist_progress_tenant_id_item_id_pk" PRIMARY KEY("tenant_id","item_id"),
	CONSTRAINT "dsm_checklist_status" CHECK ("dsm_checklist_progress"."status" in ('pending','done','na'))
);
--> statement-breakpoint
ALTER TABLE "dsm_checklist_progress" ADD CONSTRAINT "dsm_checklist_progress_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_checklist_progress" ADD CONSTRAINT "dsm_checklist_progress_updated_by_dsm_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."dsm_users"("id") ON DELETE set null ON UPDATE no action;
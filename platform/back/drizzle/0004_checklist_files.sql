CREATE TABLE "dsm_checklist_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"field_id" text NOT NULL,
	"name" text NOT NULL,
	"path" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dsm_checklist_files" ADD CONSTRAINT "dsm_checklist_files_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_checklist_files" ADD CONSTRAINT "dsm_checklist_files_uploaded_by_dsm_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."dsm_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dsm_checklist_files_item" ON "dsm_checklist_files" USING btree ("tenant_id","item_id");
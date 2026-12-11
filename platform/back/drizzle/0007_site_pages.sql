CREATE TABLE "dsm_site_pages" (
	"tenant_id" uuid NOT NULL,
	"url" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"headings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"text" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_site_pages_tenant_id_url_pk" PRIMARY KEY("tenant_id","url")
);
--> statement-breakpoint
ALTER TABLE "dsm_site_pages" ADD CONSTRAINT "dsm_site_pages_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE cascade ON UPDATE no action;
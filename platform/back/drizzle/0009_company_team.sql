CREATE TABLE "dsm_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"role" text DEFAULT 'editor' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_by" uuid,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "dsm_invites_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "dsm_invites_role" CHECK ("dsm_invites"."role" in ('owner','editor'))
);
--> statement-breakpoint
ALTER TABLE "dsm_memberships" ADD COLUMN "role" text DEFAULT 'owner' NOT NULL;--> statement-breakpoint
ALTER TABLE "dsm_invites" ADD CONSTRAINT "dsm_invites_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_invites" ADD CONSTRAINT "dsm_invites_created_by_dsm_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."dsm_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_invites" ADD CONSTRAINT "dsm_invites_accepted_by_dsm_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."dsm_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_memberships" ADD CONSTRAINT "dsm_memberships_role" CHECK ("dsm_memberships"."role" in ('owner','editor'));
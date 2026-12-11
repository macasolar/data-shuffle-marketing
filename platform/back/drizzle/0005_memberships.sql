CREATE TABLE "dsm_memberships" (
	"user_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_memberships_user_id_tenant_id_pk" PRIMARY KEY("user_id","tenant_id")
);
--> statement-breakpoint
ALTER TABLE "dsm_users" DROP CONSTRAINT "dsm_users_role";--> statement-breakpoint
ALTER TABLE "dsm_users" DROP CONSTRAINT "dsm_users_tenant";--> statement-breakpoint
ALTER TABLE "dsm_memberships" ADD CONSTRAINT "dsm_memberships_user_id_dsm_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."dsm_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_memberships" ADD CONSTRAINT "dsm_memberships_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_users" ADD CONSTRAINT "dsm_users_role" CHECK ("dsm_users"."role" in ('platform_admin','tenant_admin','reviewer','member'));--> statement-breakpoint
ALTER TABLE "dsm_users" ADD CONSTRAINT "dsm_users_tenant" CHECK (("dsm_users"."role" in ('platform_admin', 'member')) = ("dsm_users"."tenant_id" is null));
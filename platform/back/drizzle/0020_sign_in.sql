CREATE TABLE "dsm_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"subject" text NOT NULL,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_identities_provider_subject" UNIQUE("provider","subject"),
	CONSTRAINT "dsm_identities_provider" CHECK ("dsm_identities"."provider" in ('google','microsoft'))
);
--> statement-breakpoint
ALTER TABLE "dsm_users" ALTER COLUMN "password_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "dsm_identities" ADD CONSTRAINT "dsm_identities_user_id_dsm_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."dsm_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dsm_identities_user" ON "dsm_identities" USING btree ("user_id");
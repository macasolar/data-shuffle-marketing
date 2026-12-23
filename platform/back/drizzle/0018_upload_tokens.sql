CREATE TABLE "dsm_upload_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"tenant_id" uuid NOT NULL,
	"target" text NOT NULL,
	"filename" text NOT NULL,
	"mime" text,
	"api_key_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "dsm_upload_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "dsm_upload_tokens" ADD CONSTRAINT "dsm_upload_tokens_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_upload_tokens" ADD CONSTRAINT "dsm_upload_tokens_api_key_id_dsm_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."dsm_api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dsm_upload_tokens_expires" ON "dsm_upload_tokens" USING btree ("expires_at");
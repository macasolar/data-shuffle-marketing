CREATE TABLE "dsm_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_step_id" uuid NOT NULL,
	"decided_by" uuid,
	"decision" text NOT NULL,
	"edits" jsonb,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_approvals_decision" CHECK ("dsm_approvals"."decision" in ('approve','reject'))
);
--> statement-breakpoint
CREATE TABLE "dsm_artifacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"job_id" uuid,
	"step_id" text,
	"kind" text NOT NULL,
	"network" text,
	"item_index" integer DEFAULT 0 NOT NULL,
	"content" jsonb NOT NULL,
	"media_url" text,
	"external_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"ref" text NOT NULL,
	"clicks" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_artifacts_kind" CHECK ("dsm_artifacts"."kind" in ('social_post','article','image','audit','plan')),
	CONSTRAINT "dsm_artifacts_status" CHECK ("dsm_artifacts"."status" in ('pending','sending','scheduled','proposed','failed'))
);
--> statement-breakpoint
CREATE TABLE "dsm_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"scope" text NOT NULL,
	"token_enc" text,
	"refresh_enc" text,
	"expires_at" timestamp with time zone,
	"client_info" jsonb,
	CONSTRAINT "dsm_connections_scope" CHECK ("dsm_connections"."scope" in ('read','write'))
);
--> statement-breakpoint
CREATE TABLE "dsm_costs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"job_id" uuid,
	"kind" text NOT NULL,
	"amount_usd" numeric(14, 6) NOT NULL,
	"ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_costs_kind" CHECK ("dsm_costs"."kind" in ('llm','image','places','storage'))
);
--> statement-breakpoint
CREATE TABLE "dsm_job_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"step_id" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempt" integer DEFAULT 0 NOT NULL,
	"worker_id" text,
	"output" jsonb,
	"error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "dsm_job_steps_status" CHECK ("dsm_job_steps"."status" in ('pending','running','awaiting_approval','succeeded','failed','skipped'))
);
--> statement-breakpoint
CREATE TABLE "dsm_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"workflow_id" text NOT NULL,
	"workflow_version" integer NOT NULL,
	"workflow_hash" text NOT NULL,
	"input" jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"created_by" uuid,
	"total_cost_usd" numeric(14, 6) DEFAULT 0 NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_jobs_status" CHECK ("dsm_jobs"."status" in ('queued','running','awaiting_approval','succeeded','failed','cancelled','over_budget','waiting_budget'))
);
--> statement-breakpoint
CREATE TABLE "dsm_kb_entry_stats" (
	"tenant_id" uuid NOT NULL,
	"entry_id" text NOT NULL,
	"cited" integer DEFAULT 0 NOT NULL,
	"corrected" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "dsm_kb_entry_stats_tenant_id_entry_id_pk" PRIMARY KEY("tenant_id","entry_id")
);
--> statement-breakpoint
CREATE TABLE "dsm_kb_evals" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"job_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"coverage" numeric(5, 4),
	"gaps" jsonb,
	"stale_cited" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dsm_kb_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"job_id" uuid,
	"source" text NOT NULL,
	"content" text NOT NULL,
	"reason" text,
	"status" text DEFAULT 'proposed' NOT NULL,
	"kb_entry_id" text,
	"decided_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_kb_proposals_status" CHECK ("dsm_kb_proposals"."status" in ('proposed','confirmed','rejected'))
);
--> statement-breakpoint
CREATE TABLE "dsm_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"ref" text,
	"artifact_id" uuid,
	"channel" text NOT NULL,
	"contact" text,
	"notes" text,
	"status" text DEFAULT 'new' NOT NULL,
	"value_usd" numeric(14, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_leads_channel" CHECK ("dsm_leads"."channel" in ('whatsapp','form','call','audit','other')),
	CONSTRAINT "dsm_leads_status" CHECK ("dsm_leads"."status" in ('new','talking','won','lost'))
);
--> statement-breakpoint
CREATE TABLE "dsm_llm_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"job_id" uuid,
	"step_id" text,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_path" text,
	"prompt_hash" text,
	"tokens_in" integer,
	"tokens_out" integer,
	"cost_usd" numeric(14, 6),
	"latency_ms" integer,
	"prompt" text,
	"response" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dsm_model_prices" (
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"valid_from" date NOT NULL,
	"usd_per_mtok_in" numeric(14, 6),
	"usd_per_mtok_out" numeric(14, 6),
	"usd_per_image" numeric(14, 6),
	"source_url" text NOT NULL,
	CONSTRAINT "dsm_model_prices_provider_model_valid_from_pk" PRIMARY KEY("provider","model","valid_from")
);
--> statement-breakpoint
CREATE TABLE "dsm_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dsm_tenant_workflows" (
	"tenant_id" uuid NOT NULL,
	"workflow_id" text NOT NULL,
	"active_version" integer,
	"enabled" boolean DEFAULT true NOT NULL,
	CONSTRAINT "dsm_tenant_workflows_tenant_id_workflow_id_pk" PRIMARY KEY("tenant_id","workflow_id")
);
--> statement-breakpoint
CREATE TABLE "dsm_tenants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"monthly_limit_usd" numeric(14, 6),
	"paused" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_tenants_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "dsm_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dsm_users_email_unique" UNIQUE("email"),
	CONSTRAINT "dsm_users_role" CHECK ("dsm_users"."role" in ('platform_admin','tenant_admin','reviewer')),
	CONSTRAINT "dsm_users_tenant" CHECK (("dsm_users"."role" = 'platform_admin') = ("dsm_users"."tenant_id" is null))
);
--> statement-breakpoint
CREATE TABLE "dsm_workers" (
	"id" text PRIMARY KEY NOT NULL,
	"queues" text[] NOT NULL,
	"code_version" text NOT NULL,
	"last_heartbeat" timestamp with time zone DEFAULT now() NOT NULL,
	"current_step_id" uuid
);
--> statement-breakpoint
ALTER TABLE "dsm_approvals" ADD CONSTRAINT "dsm_approvals_job_step_id_dsm_job_steps_id_fk" FOREIGN KEY ("job_step_id") REFERENCES "public"."dsm_job_steps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_approvals" ADD CONSTRAINT "dsm_approvals_decided_by_dsm_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."dsm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_artifacts" ADD CONSTRAINT "dsm_artifacts_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_artifacts" ADD CONSTRAINT "dsm_artifacts_job_id_dsm_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."dsm_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_connections" ADD CONSTRAINT "dsm_connections_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_costs" ADD CONSTRAINT "dsm_costs_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_costs" ADD CONSTRAINT "dsm_costs_job_id_dsm_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."dsm_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_job_steps" ADD CONSTRAINT "dsm_job_steps_job_id_dsm_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."dsm_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_jobs" ADD CONSTRAINT "dsm_jobs_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_jobs" ADD CONSTRAINT "dsm_jobs_created_by_dsm_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."dsm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_kb_entry_stats" ADD CONSTRAINT "dsm_kb_entry_stats_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_kb_evals" ADD CONSTRAINT "dsm_kb_evals_job_id_dsm_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."dsm_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_kb_evals" ADD CONSTRAINT "dsm_kb_evals_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_kb_proposals" ADD CONSTRAINT "dsm_kb_proposals_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_kb_proposals" ADD CONSTRAINT "dsm_kb_proposals_job_id_dsm_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."dsm_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_kb_proposals" ADD CONSTRAINT "dsm_kb_proposals_decided_by_dsm_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."dsm_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_leads" ADD CONSTRAINT "dsm_leads_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_leads" ADD CONSTRAINT "dsm_leads_artifact_id_dsm_artifacts_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."dsm_artifacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_llm_calls" ADD CONSTRAINT "dsm_llm_calls_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_llm_calls" ADD CONSTRAINT "dsm_llm_calls_job_id_dsm_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."dsm_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_tenant_workflows" ADD CONSTRAINT "dsm_tenant_workflows_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dsm_users" ADD CONSTRAINT "dsm_users_tenant_id_dsm_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."dsm_tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dsm_artifacts_tenant_ref" ON "dsm_artifacts" USING btree ("tenant_id","ref");--> statement-breakpoint
CREATE INDEX "dsm_artifacts_job" ON "dsm_artifacts" USING btree ("job_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dsm_connections_tenant_provider_scope" ON "dsm_connections" USING btree ("tenant_id","provider","scope");--> statement-breakpoint
CREATE INDEX "dsm_costs_tenant_created" ON "dsm_costs" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "dsm_job_steps_job_step" ON "dsm_job_steps" USING btree ("job_id","step_id");--> statement-breakpoint
CREATE INDEX "dsm_jobs_tenant_status" ON "dsm_jobs" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "dsm_jobs_workflow" ON "dsm_jobs" USING btree ("workflow_id","workflow_version");--> statement-breakpoint
CREATE INDEX "dsm_leads_tenant" ON "dsm_leads" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "dsm_llm_calls_job" ON "dsm_llm_calls" USING btree ("job_id");
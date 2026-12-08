ALTER TABLE "dsm_artifacts" DROP CONSTRAINT "dsm_artifacts_status";--> statement-breakpoint
ALTER TABLE "dsm_kb_proposals" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "dsm_kb_proposals" ADD COLUMN "confirmed_at" date;--> statement-breakpoint
CREATE INDEX "dsm_approvals_job_step" ON "dsm_approvals" USING btree ("job_step_id");--> statement-breakpoint
CREATE INDEX "dsm_kb_proposals_to_sync" ON "dsm_kb_proposals" USING btree ("created_at") WHERE "dsm_kb_proposals"."status" = 'confirmed' and "dsm_kb_proposals"."kb_entry_id" is null;--> statement-breakpoint
CREATE INDEX "dsm_leads_artifact" ON "dsm_leads" USING btree ("artifact_id");--> statement-breakpoint
ALTER TABLE "dsm_artifacts" ADD CONSTRAINT "dsm_artifacts_status" CHECK ("dsm_artifacts"."status" in ('pending','sending','scheduled','proposed','failed','needs_attention'));--> statement-breakpoint
ALTER TABLE "dsm_kb_proposals" ADD CONSTRAINT "dsm_kb_proposals_kind" CHECK ("dsm_kb_proposals"."kind" is null or "dsm_kb_proposals"."kind" in ('price','legal','general'));
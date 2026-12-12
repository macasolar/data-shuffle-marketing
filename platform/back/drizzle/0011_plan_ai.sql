UPDATE "dsm_plans" SET "limits" = "limits" || '{"ai":false}'::jsonb WHERE "id" = 'free';--> statement-breakpoint
UPDATE "dsm_plans" SET "limits" = "limits" || '{"ai":true}'::jsonb WHERE "id" IN ('esencial', 'pro', 'agencia');

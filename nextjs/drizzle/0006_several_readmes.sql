DROP INDEX IF EXISTS "repo_path_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "short_id_idx";--> statement-breakpoint
ALTER TABLE "generated_readme" ALTER COLUMN "short_id" SET DATA TYPE varchar(6);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "repo_path_short_id_idx" ON "generated_readme" USING btree ("repo_path","short_id");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "generated_readme" ADD CONSTRAINT "generated_readme_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

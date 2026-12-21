ALTER TABLE "builds" ADD COLUMN "autor" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "ix_builds_clase" ON "builds" USING btree ("clase","actualizada");
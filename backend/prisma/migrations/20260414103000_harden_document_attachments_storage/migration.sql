-- Harden document attachments storage metadata and retention controls.
ALTER TABLE "document_attachments"
ADD COLUMN "storage_key" VARCHAR(500),
ADD COLUMN "content_sha256" VARCHAR(64),
ADD COLUMN "retention_until" TIMESTAMPTZ(6),
ADD COLUMN "deleted_at" TIMESTAMPTZ(6);

UPDATE "document_attachments"
SET "storage_key" = "file_path"
WHERE "storage_key" IS NULL;

ALTER TABLE "document_attachments"
ALTER COLUMN "storage_key" SET NOT NULL;

CREATE INDEX "document_attachments_retention_until_idx"
ON "document_attachments"("retention_until");

CREATE INDEX "document_attachments_deleted_at_idx"
ON "document_attachments"("deleted_at");

ALTER TABLE "cases"
  ADD COLUMN "has_nose_vector" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "has_body_vector" BOOLEAN NOT NULL DEFAULT false;

UPDATE "cases"
SET
  "has_nose_vector" = COALESCE(("biometric_metadata"->>'has_nose_stream')::boolean, false),
  "has_body_vector" = COALESCE(("biometric_metadata"->>'has_body_stream')::boolean, false)
WHERE "biometric_metadata" IS NOT NULL;

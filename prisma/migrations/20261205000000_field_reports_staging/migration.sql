ALTER TABLE "cases"
  DROP COLUMN IF EXISTS "intake_stage";

CREATE TABLE "field_reports" (
  "id" TEXT NOT NULL,
  "case_number" TEXT NOT NULL,
  "rescued_at" TIMESTAMP(3) NOT NULL,
  "rescue_area" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "reporter_name" TEXT NOT NULL,
  "reporter_phone" TEXT NOT NULL,
  "reporter_address" TEXT NOT NULL,
  "animal_type" TEXT NOT NULL,
  "custom_animal_type" TEXT,
  "submitted_by_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "field_reports_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "field_reports_case_number_key" ON "field_reports"("case_number");

ALTER TABLE "field_reports"
  ADD CONSTRAINT "field_reports_submitted_by_id_fkey"
  FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "workshop"."job_category" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_ar" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_category_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "workshop"."job_card" ADD COLUMN "category_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "job_category_company_id_id_key" ON "workshop"."job_category"("company_id", "id");

-- CreateIndex
CREATE INDEX "job_card_company_id_category_id_idx" ON "workshop"."job_card"("company_id", "category_id");

-- AddForeignKey
ALTER TABLE "workshop"."job_category" ADD CONSTRAINT "job_category_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "org"."company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: the pair keeps a job inside its own company's categories.
ALTER TABLE "workshop"."job_card" ADD CONSTRAINT "job_card_company_id_category_id_fkey" FOREIGN KEY ("company_id", "category_id") REFERENCES "workshop"."job_category"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules.
ALTER TABLE "workshop"."job_category"
  ADD CONSTRAINT job_category_name_present CHECK (length(btrim(name)) BETWEEN 1 AND 100);

-- One category per name in a company, whatever the letter case.
CREATE UNIQUE INDEX job_category_name_unique ON workshop.job_category (company_id, lower(name));

-- Delivered and cancelled jobs stay closed records. The one exception (owner's decision
-- 2026-12-04): their category, which only classifies them, may be set or changed. Every other
-- column must be exactly as it was.
CREATE OR REPLACE FUNCTION workshop.guard_closed_job() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('delivered', 'cancelled') THEN
    IF TG_OP = 'UPDATE'
       AND NEW.category_id IS DISTINCT FROM OLD.category_id
       AND (to_jsonb(NEW) - ARRAY['category_id', 'version', 'updated_at'])
         = (to_jsonb(OLD) - ARRAY['category_id', 'version', 'updated_at']) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'ERP: job % is % and cannot be changed', OLD.number, OLD.status
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;

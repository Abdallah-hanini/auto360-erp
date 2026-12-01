-- Serverless runtime: when each company's alerts were last checked on demand. New table only.
-- CreateTable
CREATE TABLE "reporting"."alert_check" (
    "company_id" UUID NOT NULL,
    "checked_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "alert_check_pkey" PRIMARY KEY ("company_id")
);

-- AddForeignKey
ALTER TABLE "reporting"."alert_check" ADD CONSTRAINT "alert_check_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "org"."company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


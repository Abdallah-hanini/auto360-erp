-- CreateTable
CREATE TABLE "reporting"."alert_settings" (
    "company_id" UUID NOT NULL,
    "overdue_days" INTEGER NOT NULL DEFAULT 60,
    "stock_enabled" BOOLEAN NOT NULL DEFAULT true,
    "receivables_enabled" BOOLEAN NOT NULL DEFAULT true,
    "payables_enabled" BOOLEAN NOT NULL DEFAULT true,
    "reconciliation_enabled" BOOLEAN NOT NULL DEFAULT true,
    "margin_enabled" BOOLEAN NOT NULL DEFAULT true,
    "target_enabled" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_settings_pkey" PRIMARY KEY ("company_id")
);

-- CreateTable
CREATE TABLE "reporting"."alert_event" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "branch_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'open',
    "count" INTEGER,
    "amount" DECIMAL(16,2),
    "expected" DECIMAL(16,2),
    "opened_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(6),

    CONSTRAINT "alert_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "alert_event_company_id_opened_at_idx" ON "reporting"."alert_event"("company_id", "opened_at" DESC);

-- AddForeignKey
ALTER TABLE "reporting"."alert_settings" ADD CONSTRAINT "alert_settings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "org"."company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reporting"."alert_event" ADD CONSTRAINT "alert_event_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "org"."company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reporting"."alert_event" ADD CONSTRAINT "alert_event_company_id_branch_id_fkey" FOREIGN KEY ("company_id", "branch_id") REFERENCES "org"."branch"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- R3b1 rules.
ALTER TABLE "reporting"."alert_settings"
  ADD CONSTRAINT alert_settings_overdue_days_range CHECK (overdue_days BETWEEN 1 AND 365);

ALTER TABLE "reporting"."alert_event"
  ADD CONSTRAINT alert_event_key_valid CHECK (key IN (
    'stock_out', 'stock_low', 'receivables_overdue', 'payables_overdue',
    'receivables_unreconciled', 'payables_unreconciled', 'sales_behind_target', 'negative_gross_margin')),
  ADD CONSTRAINT alert_event_status_valid CHECK (status IN ('open', 'resolved')),
  ADD CONSTRAINT alert_event_resolved_iff CHECK ((status = 'resolved') = (resolved_at IS NOT NULL)),
  ADD CONSTRAINT alert_event_count_nonnegative CHECK (count IS NULL OR count >= 0);

-- At most one open alert per company, alert and branch (company-wide = empty branch).
CREATE UNIQUE INDEX alert_event_one_open ON reporting.alert_event (company_id, key, branch_id)
  NULLS NOT DISTINCT WHERE status = 'open';

-- New notification: an alert was raised.
ALTER TABLE platform.notification DROP CONSTRAINT notification_kind_valid;
ALTER TABLE platform.notification ADD CONSTRAINT notification_kind_valid CHECK (kind IN (
  'journal_reversed', 'role_granted', 'role_revoked', 'role_changed', 'period_closed',
  'export_ready', 'export_failed', 'job_assigned', 'job_rework', 'job_ready',
  'job_addition_proposed', 'job_addition_approved', 'job_addition_declined',
  'job_part_arrived', 'alert_opened'));

-- The owner manages alert settings: a new permission, given to the company administrator role.
UPDATE iam.role
   SET permissions = (
         SELECT array_agg(DISTINCT p ORDER BY p)
           FROM unnest(permissions || ARRAY['reports.alerts.manage']) AS p),
       version = version + 1,
       updated_at = now()
 WHERE is_system AND code = 'company-admin';

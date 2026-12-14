-- CreateTable
CREATE TABLE "workshop"."vehicle_inspection" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "odometer" INTEGER,
    "note_important" TEXT,
    "note_wear" TEXT,
    "note_other" TEXT,
    "score" DECIMAL(4,1),
    "grade" TEXT,
    "created_by" UUID NOT NULL,
    "completed_by" UUID,
    "completed_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_inspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workshop"."vehicle_inspection_point" (
    "company_id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "point_key" TEXT NOT NULL,
    "section_key" TEXT NOT NULL,
    "rating" TEXT,
    "findings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "note" TEXT,
    "reading" INTEGER,

    CONSTRAINT "vehicle_inspection_point_pkey" PRIMARY KEY ("inspection_id","point_key")
);

-- CreateTable
CREATE TABLE "workshop"."vehicle_inspection_section_note" (
    "company_id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "section_key" TEXT NOT NULL,
    "note" TEXT NOT NULL,

    CONSTRAINT "vehicle_inspection_section_note_pkey" PRIMARY KEY ("inspection_id","section_key")
);

-- CreateTable
CREATE TABLE "workshop"."vehicle_inspection_photo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "point_key" TEXT NOT NULL,
    "caption" TEXT,
    "content" BYTEA NOT NULL,
    "thumbnail" BYTEA NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_inspection_photo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workshop"."vehicle_inspection_share" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_by" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "view_count" INTEGER NOT NULL DEFAULT 0,
    "last_viewed_at" TIMESTAMPTZ(6),

    CONSTRAINT "vehicle_inspection_share_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vehicle_inspection_company_id_vehicle_id_idx" ON "workshop"."vehicle_inspection"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_inspection_company_id_id_key" ON "workshop"."vehicle_inspection"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_inspection_company_id_job_id_key" ON "workshop"."vehicle_inspection"("company_id", "job_id");

-- CreateIndex
CREATE INDEX "vehicle_inspection_photo_inspection_id_created_at_idx" ON "workshop"."vehicle_inspection_photo"("inspection_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_inspection_share_token_hash_key" ON "workshop"."vehicle_inspection_share"("token_hash");

-- CreateIndex
CREATE INDEX "vehicle_inspection_share_inspection_id_idx" ON "workshop"."vehicle_inspection_share"("inspection_id");

-- AddForeignKey
ALTER TABLE "workshop"."vehicle_inspection" ADD CONSTRAINT "vehicle_inspection_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "org"."company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop"."vehicle_inspection" ADD CONSTRAINT "vehicle_inspection_company_id_branch_id_fkey" FOREIGN KEY ("company_id", "branch_id") REFERENCES "org"."branch"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop"."vehicle_inspection" ADD CONSTRAINT "vehicle_inspection_company_id_job_id_fkey" FOREIGN KEY ("company_id", "job_id") REFERENCES "workshop"."job_card"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop"."vehicle_inspection" ADD CONSTRAINT "vehicle_inspection_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "crm"."vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop"."vehicle_inspection_point" ADD CONSTRAINT "vehicle_inspection_point_company_id_inspection_id_fkey" FOREIGN KEY ("company_id", "inspection_id") REFERENCES "workshop"."vehicle_inspection"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop"."vehicle_inspection_section_note" ADD CONSTRAINT "vehicle_inspection_section_note_company_id_inspection_id_fkey" FOREIGN KEY ("company_id", "inspection_id") REFERENCES "workshop"."vehicle_inspection"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop"."vehicle_inspection_photo" ADD CONSTRAINT "vehicle_inspection_photo_company_id_inspection_id_fkey" FOREIGN KEY ("company_id", "inspection_id") REFERENCES "workshop"."vehicle_inspection"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop"."vehicle_inspection_share" ADD CONSTRAINT "vehicle_inspection_share_company_id_inspection_id_fkey" FOREIGN KEY ("company_id", "inspection_id") REFERENCES "workshop"."vehicle_inspection"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written rules -------------------------------------------------------

ALTER TABLE workshop.vehicle_inspection
  ADD CONSTRAINT vehicle_inspection_status CHECK (status IN ('draft', 'completed')),
  ADD CONSTRAINT vehicle_inspection_completion CHECK (
    (status = 'completed') = (completed_at IS NOT NULL)
    AND (completed_at IS NULL) = (completed_by IS NULL)
    AND (status = 'completed') = (score IS NOT NULL AND grade IS NOT NULL)),
  ADD CONSTRAINT vehicle_inspection_score CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
  ADD CONSTRAINT vehicle_inspection_grade CHECK (grade IS NULL OR grade IN ('A+', 'A', 'B+', 'B', 'C', 'D', 'F')),
  ADD CONSTRAINT vehicle_inspection_odometer CHECK (odometer IS NULL OR odometer >= 0),
  ADD CONSTRAINT vehicle_inspection_notes CHECK (
    coalesce(length(note_important), 0) <= 2000 AND coalesce(length(note_wear), 0) <= 2000
    AND coalesce(length(note_other), 0) <= 2000);

ALTER TABLE workshop.vehicle_inspection_point
  ADD CONSTRAINT vehicle_inspection_point_rating CHECK (
    rating IS NULL OR rating IN ('very_good', 'good', 'bad', 'not_available')),
  ADD CONSTRAINT vehicle_inspection_point_keys CHECK (
    point_key ~ '^[a-z0-9_]{1,40}$'
    AND section_key IN ('electrical', 'ac', 'body', 'chassis', 'suspension', 'powertrain', 'safety', 'road_test')),
  ADD CONSTRAINT vehicle_inspection_point_reading CHECK (reading IS NULL OR reading BETWEEN 0 AND 2000),
  ADD CONSTRAINT vehicle_inspection_point_findings CHECK (
    cardinality(findings) <= 12
    AND (cardinality(findings) = 0 OR rating IS NULL OR rating IN ('good', 'bad'))),
  ADD CONSTRAINT vehicle_inspection_point_note CHECK (note IS NULL OR length(note) <= 500);

ALTER TABLE workshop.vehicle_inspection_section_note
  ADD CONSTRAINT vehicle_inspection_section_note_valid CHECK (
    section_key IN ('electrical', 'ac', 'body', 'chassis', 'suspension', 'powertrain', 'safety', 'road_test')
    AND length(btrim(note)) BETWEEN 1 AND 1000);

ALTER TABLE workshop.vehicle_inspection_photo
  ADD CONSTRAINT vehicle_inspection_photo_point CHECK (point_key ~ '^[a-z0-9_]{1,40}$'),
  ADD CONSTRAINT vehicle_inspection_photo_size CHECK (size_bytes = octet_length(content) AND size_bytes BETWEEN 1 AND 5242880
    AND octet_length(thumbnail) BETWEEN 1 AND 524288),
  ADD CONSTRAINT vehicle_inspection_photo_dimensions CHECK (width BETWEEN 1 AND 4096 AND height BETWEEN 1 AND 4096),
  ADD CONSTRAINT vehicle_inspection_photo_sha256 CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT vehicle_inspection_photo_caption CHECK (caption IS NULL OR length(caption) <= 200);

ALTER TABLE workshop.vehicle_inspection_share
  ADD CONSTRAINT vehicle_inspection_share_token CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT vehicle_inspection_share_expiry CHECK (expires_at > created_at),
  ADD CONSTRAINT vehicle_inspection_share_revocation CHECK ((revoked_by IS NULL) = (revoked_at IS NULL)),
  ADD CONSTRAINT vehicle_inspection_share_views CHECK (view_count >= 0);

-- A completed report is a record: it is never changed or deleted. A draft is never deleted either
-- (it stays on its job as evidence of what was found).
CREATE FUNCTION workshop.guard_vehicle_inspection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'vehicle_inspection_delete_forbidden' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status = 'completed' THEN
    RAISE EXCEPTION 'vehicle_inspection_completed' USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.company_id <> OLD.company_id OR NEW.job_id <> OLD.job_id OR NEW.vehicle_id <> OLD.vehicle_id
     OR NEW.branch_id <> OLD.branch_id OR NEW.created_by <> OLD.created_by THEN
    RAISE EXCEPTION 'vehicle_inspection_identity_fixed' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER vehicle_inspection_guard BEFORE UPDATE OR DELETE ON workshop.vehicle_inspection
  FOR EACH ROW EXECUTE FUNCTION workshop.guard_vehicle_inspection();

-- Points, section notes and photos change only while their inspection is a draft.
CREATE FUNCTION workshop.guard_vehicle_inspection_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  st text;
BEGIN
  SELECT status INTO st FROM workshop.vehicle_inspection
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.inspection_id ELSE NEW.inspection_id END;
  IF st = 'completed' THEN
    RAISE EXCEPTION 'vehicle_inspection_completed' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.inspection_id <> OLD.inspection_id THEN
    RAISE EXCEPTION 'vehicle_inspection_identity_fixed' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER vehicle_inspection_point_guard BEFORE INSERT OR UPDATE OR DELETE ON workshop.vehicle_inspection_point
  FOR EACH ROW EXECUTE FUNCTION workshop.guard_vehicle_inspection_child();
CREATE TRIGGER vehicle_inspection_section_note_guard BEFORE INSERT OR UPDATE OR DELETE ON workshop.vehicle_inspection_section_note
  FOR EACH ROW EXECUTE FUNCTION workshop.guard_vehicle_inspection_child();
CREATE TRIGGER vehicle_inspection_photo_guard BEFORE INSERT OR UPDATE OR DELETE ON workshop.vehicle_inspection_photo
  FOR EACH ROW EXECUTE FUNCTION workshop.guard_vehicle_inspection_child();

-- Photos never change once stored (they may be removed while the report is a draft).
CREATE FUNCTION workshop.vehicle_inspection_photo_no_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'vehicle_inspection_photo_immutable' USING ERRCODE = 'restrict_violation';
END;
$$;
CREATE TRIGGER vehicle_inspection_photo_no_update BEFORE UPDATE ON workshop.vehicle_inspection_photo
  FOR EACH ROW EXECUTE FUNCTION workshop.vehicle_inspection_photo_no_update();

-- Share links: only for completed reports; afterwards only the revocation and the view counter change.
CREATE FUNCTION workshop.guard_vehicle_inspection_share() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'vehicle_inspection_share_delete_forbidden' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM workshop.vehicle_inspection
                    WHERE id = NEW.inspection_id AND status = 'completed') THEN
      RAISE EXCEPTION 'vehicle_inspection_share_needs_completed_report' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.revoked_at IS NOT NULL OR NEW.view_count <> 0 THEN
      RAISE EXCEPTION 'vehicle_inspection_share_starts_active' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['revoked_by', 'revoked_at', 'view_count', 'last_viewed_at'])
       <> (to_jsonb(OLD) - ARRAY['revoked_by', 'revoked_at', 'view_count', 'last_viewed_at'])
     OR (OLD.revoked_at IS NOT NULL AND (NEW.revoked_at IS DISTINCT FROM OLD.revoked_at
                                          OR NEW.revoked_by IS DISTINCT FROM OLD.revoked_by))
     OR NEW.view_count < OLD.view_count THEN
    RAISE EXCEPTION 'vehicle_inspection_share_immutable' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER vehicle_inspection_share_guard BEFORE INSERT OR UPDATE OR DELETE ON workshop.vehicle_inspection_share
  FOR EACH ROW EXECUTE FUNCTION workshop.guard_vehicle_inspection_share();

-- Timeline: the full inspection report's steps appear on the job.
ALTER TABLE workshop.job_event DROP CONSTRAINT job_event_kind_valid;
ALTER TABLE workshop.job_event ADD CONSTRAINT job_event_kind_valid CHECK (kind IN (
  'created', 'status', 'assignment', 'task_done', 'task_reopened', 'qc_pass', 'qc_fail', 'note', 'updated',
  'inspection', 'photo_added', 'photo_removed',
  'addition_proposed', 'addition_approved', 'addition_declined', 'addition_withdrawn', 'bay',
  'quote_issued', 'quote_approved', 'quote_declined',
  'invoice_posted', 'credit_note_posted', 'payment_received', 'unpaid_release',
  'part_reserved', 'part_released', 'part_issued', 'part_returned',
  'part_ordered', 'part_arrived', 'part_order_cancelled',
  'report_started', 'report_completed', 'report_shared', 'report_share_revoked'));

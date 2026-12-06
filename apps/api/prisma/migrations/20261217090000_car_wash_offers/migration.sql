-- AlterTable
ALTER TABLE "carwash"."discount" ADD COLUMN     "offer_id" UUID;

-- CreateTable
CREATE TABLE "carwash"."offer" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_ar" TEXT,
    "percent" DECIMAL(5,2) NOT NULL,
    "service_id" UUID,
    "earn_service_id" UUID,
    "threshold" INTEGER,
    "points_per_unit" DECIMAL(9,4),
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "ended_by" UUID,
    "ended_at" TIMESTAMPTZ(6),

    CONSTRAINT "offer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carwash"."loyalty_entry" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "order_id" UUID,
    "kind" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "reason" TEXT,
    "idempotency_key" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loyalty_entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "offer_company_id_id_key" ON "carwash"."offer"("company_id", "id");

-- CreateIndex
CREATE INDEX "loyalty_entry_company_id_offer_id_customer_id_idx" ON "carwash"."loyalty_entry"("company_id", "offer_id", "customer_id");

-- CreateIndex
CREATE INDEX "loyalty_entry_order_id_idx" ON "carwash"."loyalty_entry"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_entry_company_id_idempotency_key_key" ON "carwash"."loyalty_entry"("company_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "carwash"."offer" ADD CONSTRAINT "offer_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "org"."company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."offer" ADD CONSTRAINT "offer_company_id_service_id_fkey" FOREIGN KEY ("company_id", "service_id") REFERENCES "carwash"."service"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."offer" ADD CONSTRAINT "offer_company_id_earn_service_id_fkey" FOREIGN KEY ("company_id", "earn_service_id") REFERENCES "carwash"."service"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."loyalty_entry" ADD CONSTRAINT "loyalty_entry_company_id_offer_id_fkey" FOREIGN KEY ("company_id", "offer_id") REFERENCES "carwash"."offer"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."loyalty_entry" ADD CONSTRAINT "loyalty_entry_company_id_customer_id_fkey" FOREIGN KEY ("company_id", "customer_id") REFERENCES "crm"."customer"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."loyalty_entry" ADD CONSTRAINT "loyalty_entry_company_id_order_id_fkey" FOREIGN KEY ("company_id", "order_id") REFERENCES "carwash"."wash_order"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."discount" ADD CONSTRAINT "discount_company_id_offer_id_fkey" FOREIGN KEY ("company_id", "offer_id") REFERENCES "carwash"."offer"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written rules -------------------------------------------------------

ALTER TABLE carwash.offer
  ADD CONSTRAINT offer_terms CHECK (
    kind IN ('promotion', 'visits', 'points')
    AND length(btrim(name)) > 0
    AND percent > 0 AND percent <= 100
    AND (kind = 'promotion') = (threshold IS NULL) AND (threshold IS NULL OR threshold > 0)
    AND (kind = 'points') = (points_per_unit IS NOT NULL) AND (points_per_unit IS NULL OR points_per_unit > 0)
    AND (earn_service_id IS NULL OR kind = 'visits')
    AND (ends_on IS NULL OR ends_on >= starts_on)),
  ADD CONSTRAINT offer_approval CHECK ((approved_by IS NULL) = (approved_at IS NULL)
    AND (approved_by IS NULL OR approved_by <> created_by)),
  ADD CONSTRAINT offer_ending CHECK ((ended_by IS NULL) = (ended_at IS NULL));

-- An offer's terms never change; it is approved once and ended once.
CREATE FUNCTION carwash.guard_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'offer_delete_forbidden' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.approved_by IS NOT NULL OR NEW.ended_by IS NOT NULL THEN
      RAISE EXCEPTION 'offer_starts_proposed' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['approved_by', 'approved_at', 'ended_by', 'ended_at'])
       <> (to_jsonb(OLD) - ARRAY['approved_by', 'approved_at', 'ended_by', 'ended_at'])
     OR OLD.ended_at IS NOT NULL
     OR (OLD.approved_by IS NOT NULL AND NEW.approved_by IS DISTINCT FROM OLD.approved_by) THEN
    RAISE EXCEPTION 'offer_immutable' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER offer_guard BEFORE INSERT OR UPDATE OR DELETE ON carwash.offer
  FOR EACH ROW EXECUTE FUNCTION carwash.guard_offer();

ALTER TABLE carwash.loyalty_entry ADD CONSTRAINT loyalty_entry_shape CHECK (
  CASE kind
    WHEN 'earn' THEN units > 0 AND order_id IS NOT NULL
    WHEN 'redeem' THEN units < 0 AND order_id IS NOT NULL
    WHEN 'return' THEN units > 0 AND order_id IS NOT NULL
    WHEN 'adjust' THEN units <> 0 AND order_id IS NULL AND idempotency_key IS NOT NULL
                       AND length(btrim(coalesce(reason, ''))) > 0
    ELSE false
  END);
-- A wash counts once towards a programme.
CREATE UNIQUE INDEX loyalty_entry_earned_once ON carwash.loyalty_entry (offer_id, order_id) WHERE kind = 'earn';
CREATE TRIGGER loyalty_entry_immutable BEFORE UPDATE OR DELETE ON carwash.loyalty_entry
  FOR EACH ROW EXECUTE FUNCTION platform.forbid_mutation();

-- Nobody spends what they do not have, and nothing comes back that was not spent.
CREATE FUNCTION carwash.guard_loyalty() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.offer_id::text || ':' || NEW.customer_id::text, 0));
  IF NOT EXISTS (SELECT 1 FROM carwash.offer o WHERE o.id = NEW.offer_id AND o.kind <> 'promotion') THEN
    RAISE EXCEPTION 'loyalty_no_programme' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.order_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM carwash.wash_order w WHERE w.id = NEW.order_id AND w.customer_id = NEW.customer_id) THEN
    RAISE EXCEPTION 'loyalty_wrong_customer' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.kind = 'return' AND NEW.units > -(SELECT coalesce(sum(e.units), 0) FROM carwash.loyalty_entry e
       WHERE e.offer_id = NEW.offer_id AND e.order_id = NEW.order_id AND e.kind IN ('redeem', 'return')) THEN
    RAISE EXCEPTION 'loyalty_return_exceeds' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT coalesce(sum(e.units), 0) FROM carwash.loyalty_entry e
       WHERE e.offer_id = NEW.offer_id AND e.customer_id = NEW.customer_id) + NEW.units < 0 THEN
    RAISE EXCEPTION 'loyalty_balance_negative' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER loyalty_entry_guard BEFORE INSERT ON carwash.loyalty_entry
  FOR EACH ROW EXECUTE FUNCTION carwash.guard_loyalty();

-- A discount that names an offer carries that offer's author and approver, and only a running
-- (approved, not ended) offer can be put on an order.
CREATE FUNCTION carwash.guard_offer_discount() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  f carwash.offer%ROWTYPE;
BEGIN
  IF NEW.offer_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO f FROM carwash.offer WHERE id = NEW.offer_id;
  IF f.approved_by IS NULL OR NEW.set_by <> f.created_by OR NEW.approved_by IS DISTINCT FROM f.approved_by THEN
    RAISE EXCEPTION 'discount_offer_not_approved' USING ERRCODE = 'check_violation';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.offer_id IS DISTINCT FROM OLD.offer_id) THEN
    IF f.ended_at IS NOT NULL THEN
      RAISE EXCEPTION 'discount_offer_ended' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.pct <> OLD.pct THEN
    RAISE EXCEPTION 'discount_offer_fixed' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER discount_offer_guard BEFORE INSERT OR UPDATE ON carwash.discount
  FOR EACH ROW EXECUTE FUNCTION carwash.guard_offer_discount();

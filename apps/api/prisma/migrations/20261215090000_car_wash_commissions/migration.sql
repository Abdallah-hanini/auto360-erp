-- CreateTable
CREATE TABLE "carwash"."commission_rule" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "service_id" UUID,
    "kind" TEXT NOT NULL,
    "value" DECIMAL(12,4) NOT NULL,
    "effective_from" DATE NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_rule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carwash"."commission_entry" (
    "company_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "line_seq" INTEGER NOT NULL,
    "user_id" UUID NOT NULL,
    "rule_id" UUID NOT NULL,
    "base" DECIMAL(18,2) NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,
    "sharers" INTEGER NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "earned_on" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_entry_pkey" PRIMARY KEY ("order_id","line_seq","user_id")
);

-- CreateIndex
CREATE INDEX "commission_rule_company_id_service_id_effective_from_idx" ON "carwash"."commission_rule"("company_id", "service_id", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "commission_rule_company_id_id_key" ON "carwash"."commission_rule"("company_id", "id");

-- CreateIndex
CREATE INDEX "commission_entry_company_id_earned_on_idx" ON "carwash"."commission_entry"("company_id", "earned_on");

-- CreateIndex
CREATE INDEX "commission_entry_company_id_user_id_earned_on_idx" ON "carwash"."commission_entry"("company_id", "user_id", "earned_on");

-- CreateIndex
CREATE INDEX "commission_entry_company_id_rule_id_idx" ON "carwash"."commission_entry"("company_id", "rule_id");

-- AddForeignKey
ALTER TABLE "carwash"."commission_rule" ADD CONSTRAINT "commission_rule_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "org"."company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."commission_rule" ADD CONSTRAINT "commission_rule_company_id_service_id_fkey" FOREIGN KEY ("company_id", "service_id") REFERENCES "carwash"."service"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."commission_entry" ADD CONSTRAINT "commission_entry_company_id_order_id_fkey" FOREIGN KEY ("company_id", "order_id") REFERENCES "carwash"."wash_order"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."commission_entry" ADD CONSTRAINT "commission_entry_company_id_rule_id_fkey" FOREIGN KEY ("company_id", "rule_id") REFERENCES "carwash"."commission_rule"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written rules -------------------------------------------------------

ALTER TABLE carwash.commission_rule ADD CONSTRAINT commission_rule_value CHECK (
  kind IN ('fixed', 'percent') AND value >= 0 AND (kind <> 'percent' OR value <= 100));
ALTER TABLE carwash.commission_entry ADD CONSTRAINT commission_entry_values CHECK (
  base >= 0 AND total >= 0 AND amount >= 0 AND amount <= total AND sharers >= 1);

-- Rules and earnings are history: added, never changed or removed.
CREATE TRIGGER commission_rule_immutable BEFORE UPDATE OR DELETE ON carwash.commission_rule
  FOR EACH ROW EXECUTE FUNCTION platform.forbid_mutation();
CREATE TRIGGER commission_entry_immutable BEFORE UPDATE OR DELETE ON carwash.commission_entry
  FOR EACH ROW EXECUTE FUNCTION platform.forbid_mutation();

-- Only a completed wash earns, for the people on it, on a line it sold, once.
CREATE OR REPLACE FUNCTION carwash.guard_commission_entry() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM carwash.wash_order o
                  WHERE o.id = NEW.order_id AND o.status = 'completed' AND o.branch_id = NEW.branch_id)
     OR NOT EXISTS (SELECT 1 FROM carwash.order_staff s
                     WHERE s.order_id = NEW.order_id AND s.user_id = NEW.user_id)
     OR NOT EXISTS (SELECT 1 FROM carwash.order_line l
                     WHERE l.order_id = NEW.order_id AND l.seq = NEW.line_seq) THEN
    RAISE EXCEPTION 'commission_entry_not_earned' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT COALESCE(sum(amount), 0) FROM carwash.commission_entry e
       WHERE e.order_id = NEW.order_id AND e.line_seq = NEW.line_seq) + NEW.amount > NEW.total THEN
    RAISE EXCEPTION 'commission_shares_exceed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER commission_entry_earned BEFORE INSERT ON carwash.commission_entry
  FOR EACH ROW EXECUTE FUNCTION carwash.guard_commission_entry();

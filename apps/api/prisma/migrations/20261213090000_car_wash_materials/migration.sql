-- AlterTable
ALTER TABLE "inventory"."stock_movement" ADD COLUMN     "wash_order_id" UUID;

-- CreateTable
CREATE TABLE "carwash"."service_material" (
    "company_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "part_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "service_material_pkey" PRIMARY KEY ("service_id","part_id")
);

-- CreateTable
CREATE TABLE "carwash"."order_material" (
    "company_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "part_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "movement_id" UUID,
    "cost" DECIMAL(16,2),
    "issued_by" UUID,
    "issued_at" TIMESTAMPTZ(6),

    CONSTRAINT "order_material_pkey" PRIMARY KEY ("order_id","part_id")
);

-- CreateIndex
CREATE INDEX "service_material_company_id_part_id_idx" ON "carwash"."service_material"("company_id", "part_id");

-- CreateIndex
CREATE INDEX "order_material_company_id_part_id_idx" ON "carwash"."order_material"("company_id", "part_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_material_company_id_movement_id_key" ON "carwash"."order_material"("company_id", "movement_id");

-- CreateIndex
CREATE INDEX "stock_movement_wash_order_id_idx" ON "inventory"."stock_movement"("wash_order_id");

-- AddForeignKey
ALTER TABLE "inventory"."stock_movement" ADD CONSTRAINT "stock_movement_company_id_wash_order_id_fkey" FOREIGN KEY ("company_id", "wash_order_id") REFERENCES "carwash"."wash_order"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."service_material" ADD CONSTRAINT "service_material_company_id_service_id_fkey" FOREIGN KEY ("company_id", "service_id") REFERENCES "carwash"."service"("company_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."service_material" ADD CONSTRAINT "service_material_company_id_part_id_fkey" FOREIGN KEY ("company_id", "part_id") REFERENCES "inventory"."part"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."order_material" ADD CONSTRAINT "order_material_company_id_order_id_fkey" FOREIGN KEY ("company_id", "order_id") REFERENCES "carwash"."wash_order"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."order_material" ADD CONSTRAINT "order_material_company_id_part_id_fkey" FOREIGN KEY ("company_id", "part_id") REFERENCES "inventory"."part"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."order_material" ADD CONSTRAINT "order_material_company_id_movement_id_fkey" FOREIGN KEY ("company_id", "movement_id") REFERENCES "inventory"."stock_movement"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written rules -------------------------------------------------------

-- A stock issue goes to a job or to a wash order; only jobs return parts.
ALTER TABLE inventory.stock_movement DROP CONSTRAINT stock_movement_job;
ALTER TABLE inventory.stock_movement ADD CONSTRAINT stock_movement_job CHECK (
  (kind = 'issue' AND num_nonnulls(job_id, wash_order_id) = 1)
  OR (kind = 'return' AND job_id IS NOT NULL AND wash_order_id IS NULL)
  OR (kind NOT IN ('issue', 'return') AND job_id IS NULL AND wash_order_id IS NULL));
-- A wash order never takes the same part out of stock twice.
CREATE UNIQUE INDEX "stock_movement_one_per_wash_part" ON "inventory"."stock_movement" ("wash_order_id", "part_id")
  WHERE wash_order_id IS NOT NULL;

ALTER TABLE carwash.service_material ADD CONSTRAINT service_material_quantity CHECK (quantity > 0);
ALTER TABLE carwash.order_material
  ADD CONSTRAINT order_material_quantity CHECK (quantity > 0),
  ADD CONSTRAINT order_material_issued_shape CHECK (
    (movement_id IS NULL) = (cost IS NULL)
    AND (movement_id IS NULL) = (issued_by IS NULL)
    AND (movement_id IS NULL) = (issued_at IS NULL));

-- The list is frozen when the car is taken in; a line changes once, when its movement is written.
CREATE OR REPLACE FUNCTION carwash.guard_order_material() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  m inventory.stock_movement%ROWTYPE;
  o carwash.wash_order%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'order_material_immutable' USING ERRCODE = 'restrict_violation';
  END IF;
  SELECT * INTO o FROM carwash.wash_order WHERE id = NEW.order_id;
  IF TG_OP = 'INSERT' THEN
    IF NEW.movement_id IS NOT NULL OR o.status <> 'waiting' THEN
      RAISE EXCEPTION 'order_material_frozen' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.movement_id IS NOT NULL
     OR (NEW.company_id, NEW.order_id, NEW.part_id, NEW.quantity)
        IS DISTINCT FROM (OLD.company_id, OLD.order_id, OLD.part_id, OLD.quantity) THEN
    RAISE EXCEPTION 'order_material_immutable' USING ERRCODE = 'restrict_violation';
  END IF;
  SELECT * INTO m FROM inventory.stock_movement WHERE id = NEW.movement_id;
  IF m.id IS NULL OR m.kind <> 'issue' OR m.wash_order_id IS DISTINCT FROM NEW.order_id
     OR m.part_id <> NEW.part_id OR m.branch_id <> o.branch_id
     OR m.quantity <> NEW.quantity OR m.value <> NEW.cost THEN
    RAISE EXCEPTION 'order_material_movement_mismatch' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM carwash.order_event e WHERE e.order_id = NEW.order_id AND e.kind = 'finished') THEN
    RAISE EXCEPTION 'order_material_not_washed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER order_material_guard BEFORE INSERT OR UPDATE OR DELETE ON carwash.order_material
  FOR EACH ROW EXECUTE FUNCTION carwash.guard_order_material();

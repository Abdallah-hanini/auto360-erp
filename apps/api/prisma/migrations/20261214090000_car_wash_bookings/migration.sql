-- AlterTable
ALTER TABLE "carwash"."branch_setting" ADD COLUMN     "closed_days" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "closes_minute" INTEGER,
ADD COLUMN     "opens_minute" INTEGER;

-- CreateTable
CREATE TABLE "carwash"."booking" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "vehicle_class" TEXT NOT NULL,
    "station_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'booked',
    "wash_order_id" UUID,
    "notes" TEXT,
    "cancelled_reason" TEXT,
    "created_by" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carwash"."booking_service" (
    "company_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,

    CONSTRAINT "booking_service_pkey" PRIMARY KEY ("booking_id","service_id")
);

-- CreateIndex
CREATE INDEX "booking_company_id_branch_id_starts_at_idx" ON "carwash"."booking"("company_id", "branch_id", "starts_at");

-- CreateIndex
CREATE INDEX "booking_company_id_vehicle_id_starts_at_idx" ON "carwash"."booking"("company_id", "vehicle_id", "starts_at");

-- CreateIndex
CREATE INDEX "booking_station_id_starts_at_idx" ON "carwash"."booking"("station_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "booking_company_id_id_key" ON "carwash"."booking"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "booking_company_id_wash_order_id_key" ON "carwash"."booking"("company_id", "wash_order_id");

-- CreateIndex
CREATE INDEX "booking_service_company_id_service_id_idx" ON "carwash"."booking_service"("company_id", "service_id");

-- AddForeignKey
ALTER TABLE "carwash"."booking" ADD CONSTRAINT "booking_company_id_branch_id_fkey" FOREIGN KEY ("company_id", "branch_id") REFERENCES "org"."branch"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."booking" ADD CONSTRAINT "booking_company_id_customer_id_fkey" FOREIGN KEY ("company_id", "customer_id") REFERENCES "crm"."customer"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."booking" ADD CONSTRAINT "booking_company_id_vehicle_id_fkey" FOREIGN KEY ("company_id", "vehicle_id") REFERENCES "crm"."vehicle"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."booking" ADD CONSTRAINT "booking_company_id_branch_id_station_id_fkey" FOREIGN KEY ("company_id", "branch_id", "station_id") REFERENCES "workshop"."bay"("company_id", "branch_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."booking" ADD CONSTRAINT "booking_company_id_wash_order_id_fkey" FOREIGN KEY ("company_id", "wash_order_id") REFERENCES "carwash"."wash_order"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."booking_service" ADD CONSTRAINT "booking_service_company_id_booking_id_fkey" FOREIGN KEY ("company_id", "booking_id") REFERENCES "carwash"."booking"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carwash"."booking_service" ADD CONSTRAINT "booking_service_company_id_service_id_fkey" FOREIGN KEY ("company_id", "service_id") REFERENCES "carwash"."service"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written rules -------------------------------------------------------

ALTER TABLE carwash.branch_setting ADD CONSTRAINT branch_setting_hours CHECK (
  (opens_minute IS NULL) = (closes_minute IS NULL)
  AND (opens_minute IS NULL OR (opens_minute >= 0 AND closes_minute <= 1440 AND opens_minute < closes_minute)));

ALTER TABLE carwash.booking
  ADD CONSTRAINT booking_status_valid CHECK (status IN ('booked', 'arrived', 'cancelled', 'no_show')),
  ADD CONSTRAINT booking_class_valid CHECK (vehicle_class IN ('saloon', 'suv_small', 'suv_big', 'truck')),
  ADD CONSTRAINT booking_time_range CHECK (ends_at > starts_at AND ends_at - starts_at <= interval '8 hours'),
  ADD CONSTRAINT booking_arrived_has_order CHECK ((status = 'arrived') = (wash_order_id IS NOT NULL)),
  ADD CONSTRAINT booking_cancelled_has_reason CHECK ((status = 'cancelled') = (cancelled_reason IS NOT NULL));

-- A station and a car are never held twice for the same time. Locking the station makes two
-- bookings for it wait for each other; a booking changes only while it is still "booked".
CREATE OR REPLACE FUNCTION carwash.guard_booking() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'booking_delete_forbidden' USING ERRCODE = 'restrict_violation';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status <> 'booked'
       OR (NEW.company_id, NEW.branch_id, NEW.customer_id, NEW.vehicle_id, NEW.vehicle_class, NEW.created_by)
          IS DISTINCT FROM
          (OLD.company_id, OLD.branch_id, OLD.customer_id, OLD.vehicle_id, OLD.vehicle_class, OLD.created_by) THEN
      RAISE EXCEPTION 'booking_immutable' USING ERRCODE = 'restrict_violation';
    END IF;
    IF (NEW.station_id, NEW.starts_at, NEW.ends_at) IS NOT DISTINCT FROM
       (OLD.station_id, OLD.starts_at, OLD.ends_at) THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.status <> 'booked' THEN
    RAISE EXCEPTION 'booking_starts_booked' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM 1 FROM workshop.bay b WHERE b.id = NEW.station_id AND b.kind = 'wash' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'booking_station_not_wash' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
       SELECT 1 FROM carwash.booking o
        WHERE o.id <> NEW.id AND o.status IN ('booked', 'arrived')
          AND (o.station_id = NEW.station_id OR o.vehicle_id = NEW.vehicle_id)
          AND o.starts_at < NEW.ends_at AND o.ends_at > NEW.starts_at) THEN
    RAISE EXCEPTION 'booking_overlap' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER booking_guard BEFORE INSERT OR UPDATE OR DELETE ON carwash.booking
  FOR EACH ROW EXECUTE FUNCTION carwash.guard_booking();
CREATE TRIGGER booking_service_immutable BEFORE UPDATE OR DELETE ON carwash.booking_service
  FOR EACH ROW EXECUTE FUNCTION platform.forbid_mutation();

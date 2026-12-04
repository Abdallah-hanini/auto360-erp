-- CreateTable
CREATE TABLE "inventory"."part_category" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_ar" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "part_category_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "inventory"."part" ADD COLUMN "category_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "part_category_company_id_id_key" ON "inventory"."part_category"("company_id", "id");

-- CreateIndex
CREATE INDEX "part_company_id_category_id_idx" ON "inventory"."part"("company_id", "category_id");

-- AddForeignKey
ALTER TABLE "inventory"."part_category" ADD CONSTRAINT "part_category_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "org"."company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: the pair keeps a part inside its own company's categories.
ALTER TABLE "inventory"."part" ADD CONSTRAINT "part_company_id_category_id_fkey" FOREIGN KEY ("company_id", "category_id") REFERENCES "inventory"."part_category"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules.
ALTER TABLE "inventory"."part_category"
  ADD CONSTRAINT part_category_name_present CHECK (length(btrim(name)) BETWEEN 1 AND 100);

-- One category per name in a company, whatever the letter case.
CREATE UNIQUE INDEX part_category_name_unique ON inventory.part_category (company_id, lower(name));

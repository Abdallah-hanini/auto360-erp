-- Every foreign key that a screen or a delete check walks from the parent side now has an index.
-- Additive only: indexes on small tables, nothing is dropped or rewritten.

CREATE INDEX "job_card_company_id_branch_id_idx" ON "workshop"."job_card"("company_id", "branch_id");
CREATE INDEX "job_card_company_id_customer_id_idx" ON "workshop"."job_card"("company_id", "customer_id");
CREATE INDEX "appointment_company_id_customer_id_idx" ON "workshop"."appointment"("company_id", "customer_id");
CREATE INDEX "booking_company_id_customer_id_idx" ON "carwash"."booking"("company_id", "customer_id");
CREATE INDEX "job_part_company_id_part_id_idx" ON "workshop"."job_part"("company_id", "part_id");
CREATE INDEX "stock_transfer_line_company_id_part_id_idx" ON "inventory"."stock_transfer_line"("company_id", "part_id");
CREATE INDEX "invoice_company_id_quote_id_idx" ON "workshop"."invoice"("company_id", "quote_id");
CREATE INDEX "journal_company_id_fiscal_period_id_idx" ON "accounting"."journal"("company_id", "fiscal_period_id");
CREATE INDEX "journal_company_id_branch_id_idx" ON "accounting"."journal"("company_id", "branch_id");
CREATE INDEX "supplier_bill_company_id_branch_id_idx" ON "purchasing"."supplier_bill"("company_id", "branch_id");
CREATE INDEX "alert_event_company_id_branch_id_idx" ON "reporting"."alert_event"("company_id", "branch_id");
CREATE INDEX "role_assignment_company_id_role_id_idx" ON "iam"."role_assignment"("company_id", "role_id");
CREATE INDEX "role_assignment_company_id_branch_id_idx" ON "iam"."role_assignment"("company_id", "branch_id");
CREATE INDEX "loyalty_entry_company_id_customer_id_idx" ON "carwash"."loyalty_entry"("company_id", "customer_id");
CREATE INDEX "discount_company_id_offer_id_idx" ON "carwash"."discount"("company_id", "offer_id");
CREATE INDEX "job_task_company_id_addition_id_idx" ON "workshop"."job_task"("company_id", "addition_id");
CREATE INDEX "account_company_id_parent_id_idx" ON "accounting"."account"("company_id", "parent_id");

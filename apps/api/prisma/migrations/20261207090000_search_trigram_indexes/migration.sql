-- WEB-237 global search at volume: customers, vehicles and job numbers grow without limit, like
-- journals (migration global_search). Each expression matches the one in search.service.ts exactly;
-- every side of an OR needs its own index for PostgreSQL to combine them.
--
-- Locking: CREATE INDEX blocks writes (not reads) on the table while it builds; at shop volumes this
-- is seconds. Apply outside busy hours on a large database.

CREATE INDEX customer_search_name_trgm ON crm.customer
  USING gin (reporting.search_normalize(name) gin_trgm_ops);
CREATE INDEX customer_search_name_ar_trgm ON crm.customer
  USING gin (reporting.search_normalize(coalesce(name_ar, '')) gin_trgm_ops);
CREATE INDEX customer_search_phone_trgm ON crm.customer
  USING gin (reporting.search_normalize(phone) gin_trgm_ops);
CREATE INDEX customer_search_phone_compact_trgm ON crm.customer
  USING gin (reporting.search_normalize(replace(phone, ' ', '')) gin_trgm_ops);

CREATE INDEX vehicle_search_plate_trgm ON crm.vehicle
  USING gin (reporting.search_normalize(plate) gin_trgm_ops);
CREATE INDEX vehicle_search_plate_compact_trgm ON crm.vehicle
  USING gin (reporting.search_normalize(replace(plate, ' ', '')) gin_trgm_ops);
CREATE INDEX vehicle_search_vin_trgm ON crm.vehicle
  USING gin (reporting.search_normalize(coalesce(vin, '')) gin_trgm_ops);
CREATE INDEX vehicle_search_model_trgm ON crm.vehicle
  USING gin (reporting.search_normalize(make || ' ' || model) gin_trgm_ops);

CREATE INDEX job_card_search_number_trgm ON workshop.job_card
  USING gin (reporting.search_normalize(number) gin_trgm_ops);

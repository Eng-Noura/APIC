-- Removes the earlier "BOQ-item pricing sheet" and the Rate Library.
-- Pricing & Estimation (estimate_* tables) is the only pricing system that stays.
-- DESTRUCTIVE: every row of these tables is deleted. Back up first if anything in them matters.

-- children first, then parents
DROP TABLE IF EXISTS "pricing_history";
DROP TABLE IF EXISTS "pricing_snapshot_items";
DROP TABLE IF EXISTS "pricing_snapshots";
DROP TABLE IF EXISTS "pricing_item_overrides";
DROP TABLE IF EXISTS "pricing_item_components";
DROP TABLE IF EXISTS "pricing_material_lines";
DROP TABLE IF EXISTS "pricing_items";
DROP TABLE IF EXISTS "pricing_sheets";
DROP TABLE IF EXISTS "rate_components";
DROP TABLE IF EXISTS "rate_profiles";

DROP TYPE IF EXISTS "PricingMaterialSource";
DROP TYPE IF EXISTS "PricingSheetStatus";
DROP TYPE IF EXISTS "RateScope";
DROP TYPE IF EXISTS "RateProfileType";

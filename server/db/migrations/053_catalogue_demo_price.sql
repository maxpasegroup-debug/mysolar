ALTER TABLE catalogue_products ADD COLUMN demo_price_paise bigint
  CHECK (demo_price_paise > 0);

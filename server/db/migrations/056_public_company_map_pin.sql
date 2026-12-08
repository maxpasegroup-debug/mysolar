ALTER TABLE company_branding
  ADD COLUMN public_latitude double precision,
  ADD COLUMN public_longitude double precision,
  ADD CONSTRAINT public_map_pin_complete_and_valid CHECK (
    (public_latitude IS NULL AND public_longitude IS NULL) OR
    (public_latitude IS NOT NULL AND public_longitude IS NOT NULL AND
     public_latitude BETWEEN -90 AND 90 AND public_longitude BETWEEN -180 AND 180)
  );

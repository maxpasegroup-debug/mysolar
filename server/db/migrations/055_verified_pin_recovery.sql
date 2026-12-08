ALTER TABLE mobile_credentials ADD COLUMN mobile_verified_at timestamptz;

-- The server records this event only after Twilio approves a sign-in code.
-- Check credential timestamps and later enrolment events, including concurrent transactions.
UPDATE mobile_credentials m SET mobile_verified_at = (
  SELECT max(a.created_at) FROM audit_events a
  WHERE a.actor_user_id=m.user_id AND a.action='auth.pin_login_verified'
    AND a.metadata->>'channel' IN ('sms','whatsapp','call') AND a.created_at>m.updated_at
    AND NOT EXISTS (
      SELECT 1 FROM audit_events changed WHERE changed.actor_user_id=m.user_id
        AND changed.id>a.id AND changed.action IN ('auth.local_pin_enrol','auth.pin_enabled')
    )
);

CREATE FUNCTION clear_changed_mobile_verification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.mobile IS DISTINCT FROM OLD.mobile THEN NEW.mobile_verified_at := NULL; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER clear_changed_mobile_verification BEFORE UPDATE OF mobile ON mobile_credentials
  FOR EACH ROW EXECUTE FUNCTION clear_changed_mobile_verification();

-- A NULL delivery channel identifies the existing queued email challenge.
ALTER TABLE pin_challenges
  ADD COLUMN delivery_channel text CHECK (delivery_channel IS NULL OR
    (delivery_channel IN ('sms','whatsapp','email','call') AND purpose='reset')),
  ADD COLUMN verification_sid text CHECK (verification_sid IS NULL OR
    (verification_sid ~ '^VE[0-9A-Fa-f]{32}$' AND delivery_channel IS NOT NULL));

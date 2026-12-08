-- Rotating or expiring the anonymous session also removes its pre-login proof.
CREATE TABLE pin_login_verifications (
  id uuid PRIMARY KEY,
  session_hash text NOT NULL UNIQUE REFERENCES sessions(token_hash) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_stamp text NOT NULL,
  mfa_verified_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes'),
  channel text CHECK (channel IN ('sms','whatsapp','email','call')),
  verification_sid text,
  sent_at timestamptz,
  sends integer NOT NULL DEFAULT 0 CHECK (sends BETWEEN 0 AND 4),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5)
);
CREATE INDEX pin_login_verifications_user_idx ON pin_login_verifications(user_id);
CREATE INDEX pin_login_verifications_expiry_idx ON pin_login_verifications(expires_at);

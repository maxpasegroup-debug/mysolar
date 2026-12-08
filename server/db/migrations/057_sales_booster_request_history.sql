ALTER TABLE white_label_requests
  ADD COLUMN request_kind text NOT NULL DEFAULT 'branding'
  CHECK (request_kind IN ('branding', 'sales_booster'));

-- Sales Booster has historically added a fixed prefix. An audited branding
-- consultation can contain that same text, so its recorded origin takes precedence.
UPDATE white_label_requests AS request
SET request_kind = 'sales_booster'
WHERE request.message LIKE 'Sales Booster request: %'
  AND NOT EXISTS (
    SELECT 1 FROM audit_events
    WHERE company_id = request.company_id AND target_id = request.id
      AND action = 'white_label.request_recorded'
  );

CREATE INDEX sales_booster_company_history ON white_label_requests(company_id,created_at DESC,id DESC)
  WHERE request_kind = 'sales_booster';

-- First-party lead sources. Enquiries remain in the purchase workflow and
-- converted leads stay in crm_leads, including their existing unique key.
CREATE TABLE company_growth_links (
  id uuid PRIMARY KEY,
  company_id uuid NOT NULL REFERENCES companies(id),
  kind text NOT NULL CHECK (kind IN ('channel','campaign','chatbot')),
  channel text NOT NULL CHECK (channel IN ('website','facebook','instagram','whatsapp','search','other')),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 2 AND 100),
  answers jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(answers)='array' AND
    CASE WHEN kind='chatbot' THEN jsonb_array_length(answers) BETWEEN 1 AND 6 ELSE answers='[]' END),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id, company_id)
);
CREATE UNIQUE INDEX company_growth_link_name ON company_growth_links(company_id,kind,lower(label));
CREATE INDEX company_growth_link_list ON company_growth_links(company_id,kind,created_at DESC,id);
ALTER TABLE enquiry_recipients ADD COLUMN growth_link_id uuid;
ALTER TABLE enquiry_recipients ADD CONSTRAINT enquiry_growth_source
  FOREIGN KEY(growth_link_id,company_id) REFERENCES company_growth_links(id,company_id);
CREATE INDEX enquiry_growth_link ON enquiry_recipients(company_id,growth_link_id) WHERE growth_link_id IS NOT NULL;

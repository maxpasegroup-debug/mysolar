-- Private V-CEO sources. Raw upload bytes are never persisted.
CREATE TABLE executive_documents (
 id uuid PRIMARY KEY,
 company_id uuid NOT NULL REFERENCES companies(id),
 owner_id uuid NOT NULL REFERENCES users(id),
 membership_id uuid NOT NULL,
 name_sealed text NOT NULL,
 category text NOT NULL CHECK(category IN ('manual','datasheet','installation','standard','other')),
 format text NOT NULL CHECK(format IN ('pdf','docx','xlsx','csv','txt')),
 source_bytes integer NOT NULL CHECK(source_bytes BETWEEN 1 AND 8388608),
 index_bytes integer NOT NULL CHECK(index_bytes>0),
 passage_count integer NOT NULL CHECK(passage_count BETWEEN 1 AND 25000),
 fingerprint text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(membership_id,company_id) REFERENCES company_memberships(id,company_id),
 UNIQUE(company_id,owner_id,membership_id,fingerprint),
 UNIQUE(company_id,id)
);

CREATE TABLE executive_passages (
 company_id uuid NOT NULL,
 document_id uuid NOT NULL,
 ordinal integer NOT NULL CHECK(ordinal BETWEEN 1 AND 25000),
 sealed text NOT NULL,
 terms tsvector NOT NULL,
 PRIMARY KEY(company_id,document_id,ordinal),
 FOREIGN KEY(company_id,document_id) REFERENCES executive_documents(company_id,id) ON DELETE CASCADE
);
-- Only keyed search terms reach the index. Names, text and source locations are sealed.
CREATE INDEX executive_passage_terms ON executive_passages USING gin(terms);

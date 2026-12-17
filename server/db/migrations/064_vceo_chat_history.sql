-- Only owner chat turns opt into saved replies. Existing prompts remain unchanged.
ALTER TABLE sia_requests
  ADD COLUMN conversation_id uuid,
  ADD COLUMN conversation_scope text,
  ADD COLUMN reply_sealed text,
  ADD CONSTRAINT sia_conversation_scope CHECK (
    (conversation_id IS NULL AND conversation_scope IS NULL AND reply_sealed IS NULL)
    OR (conversation_id IS NOT NULL AND conversation_scope IS NOT NULL
        AND company_id IS NOT NULL AND tool='business')
  );
CREATE INDEX sia_owner_conversations ON sia_requests
  (user_id,company_id,conversation_scope,conversation_id,created_at DESC,id DESC)
  WHERE conversation_id IS NOT NULL;

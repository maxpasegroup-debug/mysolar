-- Pre-company business chats are personal, with no company tools or records.
ALTER TABLE sia_requests
  DROP CONSTRAINT sia_conversation_scope,
  ADD CONSTRAINT sia_conversation_scope CHECK (
    (conversation_id IS NULL AND conversation_scope IS NULL AND reply_sealed IS NULL)
    OR (conversation_id IS NOT NULL AND conversation_scope IS NOT NULL AND
        ((company_id IS NOT NULL AND tool='business')
         OR (company_id IS NULL AND tool='setup')))
  );

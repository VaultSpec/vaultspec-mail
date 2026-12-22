-- Drafts: encrypted to the author's own key like Sent copies, replaced in place on every save.
ALTER TABLE messages DROP CONSTRAINT messages_kind_check;
ALTER TABLE messages ADD CONSTRAINT messages_kind_check CHECK (kind IN ('inbox', 'sent', 'draft'));

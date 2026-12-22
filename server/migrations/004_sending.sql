-- Mail sent by a VaultSpec account: the sender's address, as signed in (not as written inside the message).
-- Set on the sender's Sent copy and on copies delivered straight to other VaultSpec addresses; null for outside mail.
ALTER TABLE messages ADD COLUMN sent_from text;
ALTER TABLE messages ADD COLUMN kind text NOT NULL DEFAULT 'inbox' CHECK (kind IN ('inbox', 'sent'));
CREATE INDEX messages_sent_idx ON messages (user_id, received_at) WHERE kind = 'sent';

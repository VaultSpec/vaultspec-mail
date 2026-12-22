-- Mailboxes. Only what the server can't avoid knowing is in the clear: whose mail it is, when it came, how big it is.
-- Sender, subject, text and the spam verdict are inside the encrypted summary; the message itself is in S3, encrypted.
CREATE TABLE messages (
    id            uuid PRIMARY KEY,
    user_id       uuid NOT NULL,
    seq           bigserial NOT NULL,            -- sync cursor: grows with every insert or change
    received_at   timestamptz NOT NULL DEFAULT now(),
    size          integer NOT NULL,              -- bytes of the encrypted body
    body_key      text NOT NULL,                 -- S3 object key
    wrapped_keys  jsonb NOT NULL,                -- the message key wrapped to each recipient address key
    summary       jsonb NOT NULL,                -- encrypted summary envelope
    state         jsonb,                         -- read / section / starred, encrypted by the client
    deleted_at    timestamptz
);
CREATE UNIQUE INDEX messages_seq_idx ON messages (seq);
CREATE INDEX messages_user_seq_idx ON messages (user_id, seq);

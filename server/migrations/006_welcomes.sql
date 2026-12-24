-- The welcome message each account gets in its inbox the first time it sets up VaultSpec Mail (welcome.ts). Once only.
CREATE TABLE welcomes (
    user_id    uuid PRIMARY KEY,
    address    text NOT NULL,
    message_id uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);

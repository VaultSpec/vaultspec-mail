-- Sorting rules, custom sections and other Mail settings: one envelope per account, sealed on the device.
-- version guards against two devices overwriting each other.
CREATE TABLE mail_settings (
    user_id     uuid PRIMARY KEY,
    settings    jsonb NOT NULL,
    version     integer NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

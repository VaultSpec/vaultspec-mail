-- The Mail key directory. One active key per address; replaced keys stay so older mail can still be opened.
CREATE TABLE address_keys (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       uuid NOT NULL,                 -- the VaultSpec (Cloud) account
    address       text NOT NULL,                 -- lower case, e.g. name@vaultspecmail.com
    public_keys   jsonb NOT NULL,                -- {v, xwing, ed25519, mldsa65}, base64url
    fingerprint   text NOT NULL,
    signature     jsonb NOT NULL,                -- the address's own keys over addressKeyMessage
    private_keys  jsonb NOT NULL,                -- sealed on the device with the account's "mail" key; opaque here
    active        boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    replaced_at   timestamptz
);
CREATE UNIQUE INDEX address_keys_active_idx ON address_keys (address) WHERE active;
CREATE INDEX address_keys_user_idx ON address_keys (user_id);

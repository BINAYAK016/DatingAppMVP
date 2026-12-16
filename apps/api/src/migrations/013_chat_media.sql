ALTER TABLE messages ADD COLUMN edited_at timestamptz, ADD COLUMN unsent_at timestamptz;
CREATE TABLE chat_preferences (
  owner uuid REFERENCES users ON DELETE CASCADE,
  peer uuid REFERENCES users ON DELETE CASCADE,
  pinned boolean NOT NULL DEFAULT false,
  muted boolean NOT NULL DEFAULT false,
  PRIMARY KEY(owner,peer), CHECK(owner<>peer)
);
ALTER TABLE snaps ADD COLUMN client_id text, ADD COLUMN seconds integer NOT NULL DEFAULT 30 CHECK (seconds BETWEEN 1 AND 30),
  ADD COLUMN replay_allowed boolean NOT NULL DEFAULT false, ADD COLUMN replay_token uuid,
  ADD COLUMN replay_until timestamptz, ADD COLUMN replayed_at timestamptz,
  ADD COLUMN started_at timestamptz, ADD COLUMN viewing_id uuid,
  ADD UNIQUE(sender,recipient,client_id);
ALTER TABLE media DROP CONSTRAINT media_kind_check;
ALTER TABLE media ADD CONSTRAINT media_kind_check CHECK(kind IN ('image','video','audio'));

ALTER TABLE messages ADD COLUMN delivered_at timestamptz;
ALTER TABLE messages ADD COLUMN sender_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE messages ADD COLUMN recipient_hidden boolean NOT NULL DEFAULT false;
UPDATE messages SET delivered_at=read_at WHERE read_at IS NOT NULL;

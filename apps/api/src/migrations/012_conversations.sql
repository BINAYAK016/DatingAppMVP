ALTER TABLE users ADD COLUMN read_receipts boolean NOT NULL DEFAULT false,
                  ADD COLUMN typing_visible boolean NOT NULL DEFAULT false;
ALTER TABLE messages ADD COLUMN reply_to uuid REFERENCES messages(id) ON DELETE SET NULL,
                     ADD COLUMN recipient_reaction text CHECK (recipient_reaction IN ('heart','laugh','surprise','cheer'));
CREATE INDEX messages_reply_to ON messages(reply_to) WHERE reply_to IS NOT NULL;

ALTER TABLE posts ADD COLUMN prompt_answer text NOT NULL DEFAULT '';
ALTER TABLE posts ADD COLUMN nearby_area text;
ALTER TABLE posts ADD COLUMN nearby_until timestamptz;
ALTER TABLE comments ADD COLUMN public_to_matches boolean NOT NULL DEFAULT false;
CREATE TABLE area_presence (
 user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
 area text NOT NULL, expires_at timestamptz NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE selfie_reviews (
 id uuid PRIMARY KEY, owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 post_id uuid REFERENCES posts ON DELETE CASCADE, profile_media_id uuid REFERENCES media ON DELETE SET NULL,
 media_ids uuid[] NOT NULL, state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected','withdrawn')),
 selfie_path text, reference_paths text[] NOT NULL DEFAULT '{}',
 consent_at timestamptz NOT NULL DEFAULT now(), retention_until timestamptz NOT NULL DEFAULT now()+interval '7 days',
 reviewed_at timestamptz, reason text NOT NULL DEFAULT '', method text NOT NULL DEFAULT 'manual',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX selfie_queue ON selfie_reviews(state,created_at);
CREATE TABLE weekly_recaps (
 id uuid PRIMARY KEY, owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 week_start date NOT NULL, shared boolean NOT NULL DEFAULT false, deleted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner,week_start)
);
CREATE TABLE recap_items (
 recap_id uuid NOT NULL REFERENCES weekly_recaps ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES posts ON DELETE CASCADE,
 position smallint NOT NULL CHECK(position BETWEEN 0 AND 4),
 PRIMARY KEY(recap_id,post_id), UNIQUE(recap_id,position)
);

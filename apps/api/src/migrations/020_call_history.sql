CREATE TABLE call_history (
 id uuid PRIMARY KEY,
 caller uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 callee uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 mode text NOT NULL CHECK(mode IN ('voice','video')),
 status text NOT NULL CHECK(status IN ('ringing','active','completed','missed','declined','canceled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 accepted_at timestamptz,
 ended_at timestamptz,
 deadline_at timestamptz,
 CHECK(caller<>callee)
);
CREATE INDEX call_history_caller ON call_history(caller,created_at DESC,id);
CREATE INDEX call_history_callee ON call_history(callee,created_at DESC,id);
CREATE INDEX call_history_pending ON call_history(status,created_at) WHERE status IN ('ringing','active');

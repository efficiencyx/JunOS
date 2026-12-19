-- Every text and missed call the welcome phone showed, so the phone
-- button can open them again later. body is the text sealed under the
-- data key, NULL for a call. kind: 'text' or 'call'. tier: the welcome
-- milestone it came from, 'planned' for a plan_message text.
CREATE TABLE phone_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at      INTEGER NOT NULL,
  kind    TEXT NOT NULL,
  tier    TEXT NOT NULL,
  body    TEXT
);
CREATE INDEX phone_log_user ON phone_log(user_id, at);
INSERT INTO schema_version(v) VALUES (31);

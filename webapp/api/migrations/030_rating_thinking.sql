-- the reasoning trace the client streamed for the rated reply, sealed with enc(). NULL when none was shown.
ALTER TABLE reply_ratings ADD COLUMN thinking TEXT;
INSERT INTO schema_version(v) VALUES (30);

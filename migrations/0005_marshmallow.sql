CREATE TABLE mallow_boxes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  singer_id TEXT NOT NULL REFERENCES singers(id) ON DELETE CASCADE,
  public_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','open','paused','ended','archived')),
  deadline INTEGER,
  max_length INTEGER NOT NULL DEFAULT 500 CHECK(max_length BETWEEN 1 AND 500),
  rev INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX mallow_owner ON mallow_boxes(singer_id,id);

CREATE TABLE mallow_letters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  box_id INTEGER NOT NULL REFERENCES mallow_boxes(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  is_read INTEGER NOT NULL DEFAULT 0,
  featured INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL DEFAULT (unixepoch() + 7776000)
);
CREATE INDEX mallow_expiry ON mallow_letters(expires_at);
CREATE INDEX mallow_inbox ON mallow_letters(box_id,id);
CREATE INDEX mallow_capacity ON mallow_letters(box_id,expires_at);

-- One expiring reservation per delivery, for a rolling one-hour window.
CREATE TABLE mallow_rate_limits (
  box_id INTEGER NOT NULL REFERENCES mallow_boxes(id) ON DELETE CASCADE,
  source_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX mallow_source ON mallow_rate_limits(box_id,source_hash,expires_at);
CREATE INDEX mallow_rate_expiry ON mallow_rate_limits(expires_at);

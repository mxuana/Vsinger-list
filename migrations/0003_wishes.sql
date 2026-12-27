CREATE TABLE IF NOT EXISTS song_wishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  singer_id TEXT NOT NULL,
  norm_key TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  votes INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'done', 'hidden')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(singer_id, norm_key)
);

CREATE INDEX IF NOT EXISTS idx_song_wishes_singer_status
  ON song_wishes(singer_id, status, votes DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS wish_rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  reset_at INTEGER NOT NULL
);

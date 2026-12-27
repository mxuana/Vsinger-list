CREATE TABLE singers (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  profile TEXT NOT NULL CHECK(json_valid(profile) AND json_extract(profile,'$.id') = id),
  version INTEGER NOT NULL DEFAULT 1,
  actor TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL DEFAULT '初始化'
);

CREATE TABLE singer_versions (
  singer_id TEXT NOT NULL REFERENCES singers(id),
  version INTEGER NOT NULL,
  profile TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(singer_id, version)
);

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK(role IN ('admin','singer')),
  singer_id TEXT UNIQUE REFERENCES singers(id),
  password_hash TEXT NOT NULL,
  CHECK ((role='admin') = (singer_id IS NULL))
);

CREATE TABLE sessions (
  digest TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  host TEXT NOT NULL,
  csrf TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_account ON sessions(account_id);
CREATE INDEX sessions_expiry ON sessions(expires);

CREATE TABLE entry_keys (
  digest TEXT PRIMARY KEY,
  account_id TEXT UNIQUE NOT NULL REFERENCES accounts(id),
  host TEXT UNIQUE NOT NULL
);

CREATE TABLE login_attempts (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id),
  failures INTEGER NOT NULL,
  retry_at INTEGER NOT NULL
);

CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Snapshots and audit entries commit only when the conditional write succeeds.
CREATE TRIGGER singer_created AFTER INSERT ON singers BEGIN
  INSERT INTO singer_versions(singer_id,version,profile,actor,action) VALUES(NEW.id,NEW.version,NEW.profile,NEW.actor,NEW.action);
  INSERT INTO audit_logs(actor,action,target) VALUES(NEW.actor,NEW.action,NEW.id);
END;

CREATE TRIGGER singer_published AFTER UPDATE OF profile ON singers BEGIN
  INSERT INTO singer_versions(singer_id,version,profile,actor,action) VALUES(NEW.id,NEW.version,NEW.profile,NEW.actor,NEW.action);
  INSERT INTO audit_logs(actor,action,target) VALUES(NEW.actor,NEW.action || ' v' || NEW.version,NEW.id);
END;

CREATE TABLE IF NOT EXISTS live_stage (
  singer_id TEXT PRIMARY KEY NOT NULL
    REFERENCES singers(id) ON DELETE CASCADE,
  rev INTEGER NOT NULL CHECK(rev > 0),
  state TEXT NOT NULL CHECK(
    json_valid(state)
    AND length(CAST(state AS BLOB)) <= 2048
  ),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TRIGGER IF NOT EXISTS stage_rebase
AFTER UPDATE OF profile ON singers
WHEN EXISTS (
  SELECT 1 FROM live_stage WHERE singer_id = NEW.id
)
BEGIN
  UPDATE live_stage
  SET rev = rev + 1,
      updated_at = unixepoch(),
      state = (
        WITH fresh AS MATERIALIZED (
          SELECT key AS pos, value ->> 'id' AS id
          FROM json_each(NEW.profile, '$.songs')
        ), positions AS MATERIALIZED (
          SELECT a.key AS prev, b.pos AS next
          FROM json_each(OLD.profile, '$.songs') a
          LEFT JOIN fresh b ON b.id = (a.value ->> 'id')
        )
        SELECT json_replace(state,
          '$.m.q', json((
            SELECT json_group_array(
              coalesce(next, -1) ORDER BY j.key
            )
            FROM json_each(state, '$.m.q') j
            LEFT JOIN positions ON prev = j.value
          )),
          '$.b.q', json((
            SELECT json_group_array(
              coalesce(next, -1) ORDER BY j.key
            )
            FROM json_each(state, '$.b.q') j
            LEFT JOIN positions ON prev = j.value
          ))
        )
      )
  WHERE singer_id = NEW.id;
END;

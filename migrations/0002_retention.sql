-- Retain latest 50 versions + version 1 per singer, and latest 1,000 audit logs.
DROP TRIGGER IF EXISTS singer_published;

CREATE TRIGGER singer_published AFTER UPDATE OF profile ON singers BEGIN
  INSERT INTO singer_versions(singer_id,version,profile,actor,action) VALUES(NEW.id,NEW.version,NEW.profile,NEW.actor,NEW.action);
  INSERT INTO audit_logs(actor,action,target) VALUES(NEW.actor,NEW.action || ' v' || NEW.version,NEW.id);
  DELETE FROM singer_versions
    WHERE singer_id = NEW.id
      AND version > 1
      AND version NOT IN (
        SELECT version FROM singer_versions
        WHERE singer_id = NEW.id
        ORDER BY version DESC
        LIMIT 50
      );
  DELETE FROM audit_logs
    WHERE id NOT IN (
      SELECT id FROM audit_logs
      ORDER BY id DESC
      LIMIT 1000
    );
END;

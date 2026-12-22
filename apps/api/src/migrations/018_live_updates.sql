-- Committed invalidations only. No message text, files or profile details.
-- Folding identical NOTIFY payloads within a transaction bounds fan-out.
CREATE FUNCTION sangai_invalidate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item record; owner_id uuid;
BEGIN
  IF TG_OP='DELETE' THEN item:=OLD; ELSE item:=NEW; END IF;
  CASE TG_TABLE_NAME
    WHEN 'messages' THEN
      PERFORM pg_notify('sangai_live','social:'||item.recipient);
      IF TG_OP='UPDATE' AND NEW.read_at IS DISTINCT FROM OLD.read_at THEN RETURN NULL; END IF;
      PERFORM pg_notify('sangai_live','social:'||item.sender);
    WHEN 'notifications' THEN PERFORM pg_notify('sangai_live','social:'||item.recipient);
    WHEN 'connections' THEN
      PERFORM pg_notify('sangai_live','reset:'||item.a);
      PERFORM pg_notify('sangai_live','reset:'||item.b);
    WHEN 'blocks' THEN
      PERFORM pg_notify('sangai_live','reset:'||item.actor);
      PERFORM pg_notify('sangai_live','reset:'||item.target);
    WHEN 'users' THEN owner_id:=item.id;
    WHEN 'posts' THEN owner_id:=item.author;
    WHEN 'stories' THEN owner_id:=item.author;
    WHEN 'comments','reactions' THEN
      SELECT author INTO owner_id FROM posts WHERE id=item.post_id;
      IF owner_id IS NOT NULL THEN PERFORM pg_notify('sangai_live','social:'||owner_id); END IF;
      RETURN NULL;
  END CASE;
  IF owner_id IS NOT NULL THEN
    PERFORM pg_notify('sangai_live','reset:'||owner_id);
    PERFORM pg_notify('sangai_live','audience:'||owner_id);
  END IF;
  RETURN NULL;
END $$;
DO $$
DECLARE relation_name text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['messages','notifications','connections','blocks','users','posts','stories','comments','reactions']
  LOOP
    EXECUTE format('CREATE TRIGGER sangai_change AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION sangai_invalidate()',relation_name);
  END LOOP;
END $$;

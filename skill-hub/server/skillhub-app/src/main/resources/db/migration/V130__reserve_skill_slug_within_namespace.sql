-- Legacy duplicates remain readable until their owners resolve them.
-- Reserve all new coordinates under one transaction lock, regardless of ownership.
CREATE FUNCTION require_unique_skill_coordinate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.namespace_id = OLD.namespace_id AND NEW.slug = OLD.slug THEN
        RETURN NEW;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.namespace_id::text || ':' || NEW.slug, 485645));
    IF EXISTS (
        SELECT 1 FROM skill
        WHERE namespace_id = NEW.namespace_id AND slug = NEW.slug AND id IS DISTINCT FROM NEW.id
    ) THEN
        RAISE unique_violation USING CONSTRAINT = 'skill_namespace_slug_unique',
            MESSAGE = 'A skill already uses this slug in this space';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER require_unique_skill_coordinate
BEFORE INSERT OR UPDATE OF namespace_id, slug ON skill
FOR EACH ROW EXECUTE FUNCTION require_unique_skill_coordinate();

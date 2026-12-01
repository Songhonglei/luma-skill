-- A promoted skill keeps its IDs and packages. Its former coordinate remains reserved for reads.
ALTER TABLE skill ADD COLUMN original_namespace_id BIGINT REFERENCES namespace(id);
ALTER TABLE skill ADD COLUMN original_visibility VARCHAR(20);
ALTER TABLE skill ADD CONSTRAINT skill_original_coordinate_complete CHECK (
    (original_namespace_id IS NULL AND original_visibility IS NULL)
    OR (original_namespace_id IS NOT NULL AND original_namespace_id <> namespace_id
        AND original_visibility IN ('PUBLIC', 'NAMESPACE_ONLY'))
);
CREATE UNIQUE INDEX skill_original_coordinate_unique
    ON skill (original_namespace_id, slug) WHERE original_namespace_id IS NOT NULL;

-- Earlier team-only releases keep their original audience after global approval of the latest.
ALTER TABLE skill_version ADD COLUMN restricted_to_namespace_id BIGINT REFERENCES namespace(id);

CREATE OR REPLACE FUNCTION require_unique_skill_coordinate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.namespace_id = OLD.namespace_id AND NEW.slug = OLD.slug
            AND NEW.original_namespace_id IS NOT DISTINCT FROM OLD.original_namespace_id THEN
        RETURN NEW;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.namespace_id::text || ':' || NEW.slug, 485645));
    IF NEW.original_namespace_id IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended(NEW.original_namespace_id::text || ':' || NEW.slug, 485645));
    END IF;
    IF EXISTS (
        SELECT 1 FROM skill
        WHERE id IS DISTINCT FROM NEW.id AND slug = NEW.slug
          AND (namespace_id IN (NEW.namespace_id, NEW.original_namespace_id)
            OR original_namespace_id IN (NEW.namespace_id, NEW.original_namespace_id))
    ) THEN
        RAISE unique_violation USING CONSTRAINT = 'skill_namespace_slug_unique',
            MESSAGE = 'A skill already uses this slug in this space';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER require_unique_skill_coordinate ON skill;
CREATE TRIGGER require_unique_skill_coordinate
BEFORE INSERT OR UPDATE OF namespace_id, slug, original_namespace_id ON skill
FOR EACH ROW EXECUTE FUNCTION require_unique_skill_coordinate();

-- This inventory is read-only. Copy reconciliation is a separate maintenance operation.
CREATE VIEW global_skill_legacy_inventory AS
SELECT target.id AS copy_id, source.id AS source_id, original.slug AS source_space,
       target.slug AS skill_slug, source.owner_id IS DISTINCT FROM target.owner_id AS owner_conflict,
       EXISTS (SELECT 1 FROM skill other
           WHERE other.namespace_id = source.namespace_id AND other.slug = source.slug AND other.id <> source.id)
           AS source_slug_conflict,
       (SELECT count(*) FROM skill_version sv WHERE sv.skill_id=source.id) AS source_versions,
       (SELECT count(*) FROM skill_version tv WHERE tv.skill_id=target.id) AS copy_versions,
       (SELECT count(*) FROM skill_version tv JOIN skill_version sv ON sv.skill_id=source.id AND sv.version=tv.version
         WHERE tv.skill_id=target.id AND EXISTS (
             (SELECT file_path, sha256, file_size FROM skill_file WHERE version_id=tv.id
              EXCEPT SELECT file_path, sha256, file_size FROM skill_file WHERE version_id=sv.id)
             UNION ALL
             (SELECT file_path, sha256, file_size FROM skill_file WHERE version_id=sv.id
              EXCEPT SELECT file_path, sha256, file_size FROM skill_file WHERE version_id=tv.id)
         )) AS version_conflicts,
       EXISTS (SELECT 1 FROM skill_version v WHERE v.skill_id IN (source.id,target.id)
               AND v.status IN ('SCANNING','PENDING_REVIEW'))
       OR EXISTS (SELECT 1 FROM review_task r WHERE r.skill_id IN (source.id,target.id) AND r.status='PENDING')
       OR EXISTS (SELECT 1 FROM promotion_request p
                  WHERE (p.source_skill_id IN (source.id,target.id) OR p.target_skill_id=target.id) AND p.status='PENDING')
       OR EXISTS (SELECT 1 FROM promotion_revocation_request p
                  WHERE (p.source_skill_id=source.id OR p.target_skill_id=target.id) AND p.status='PENDING')
       OR EXISTS (SELECT 1 FROM skill_ownership_transfer t WHERE t.skill_id IN (source.id,target.id)
                  AND t.status IN ('AWAITING_OWNER','AWAITING_RECIPIENT') AND t.expires_at>CURRENT_TIMESTAMP)
       AS in_flight,
       (SELECT count(*) FROM skill_suite_version_member m WHERE m.skill_id=target.id) AS copy_suite_references,
       (SELECT count(*) FROM skill_star s WHERE s.skill_id=target.id) AS copy_stars,
       (SELECT count(*) FROM skill_subscription s WHERE s.skill_id=target.id) AS copy_subscriptions,
       (SELECT count(*) FROM skill_rating s WHERE s.skill_id=target.id) AS copy_ratings
FROM skill target LEFT JOIN skill source ON source.id=target.source_skill_id
LEFT JOIN namespace original ON original.id=source.namespace_id
JOIN namespace global ON global.id=target.namespace_id AND global.type='GLOBAL'
WHERE target.source_skill_id IS NOT NULL;

-- Retain numeric IDs from reconciled copies for exact read-only version resolution.
CREATE TABLE skill_version_alias (
    legacy_version_id BIGINT PRIMARY KEY,
    legacy_skill_id BIGINT NOT NULL,
    canonical_version_id BIGINT NOT NULL REFERENCES skill_version(id) ON DELETE CASCADE
);

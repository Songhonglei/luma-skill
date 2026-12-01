-- Run in psql during a write pause after a database and object-store backup.
-- Supply -v copy_id=<global copy ID>. The procedure aborts before altering an unsafe group.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TEMP TABLE reconcile_input ON COMMIT DROP AS SELECT :'copy_id'::bigint AS copy_id;
-- Use the registry's mode lock order. The write pause also covers jobs that do not take this lock.
SELECT id FROM registry_operating_mode WHERE id=1 FOR UPDATE;

DO $$
DECLARE
    original skill%ROWTYPE;
    replica skill%ROWTYPE;
    inventory global_skill_legacy_inventory%ROWTYPE;
BEGIN
    SELECT * INTO STRICT inventory FROM global_skill_legacy_inventory
        WHERE copy_id=(SELECT copy_id FROM reconcile_input);
    PERFORM id FROM skill WHERE id IN (inventory.source_id, inventory.copy_id) ORDER BY id FOR UPDATE;
    SELECT * INTO STRICT original FROM skill WHERE id=inventory.source_id;
    SELECT * INTO STRICT replica FROM skill WHERE id=inventory.copy_id;
    IF inventory.owner_conflict OR inventory.source_slug_conflict OR inventory.version_conflicts > 0
       OR inventory.in_flight OR inventory.copy_suite_references > 0
       OR inventory.copy_stars > 0 OR inventory.copy_subscriptions > 0 OR inventory.copy_ratings > 0
       OR original.status <> 'ACTIVE' OR replica.status <> 'ACTIVE' OR original.hidden OR replica.hidden
       OR original.visibility NOT IN ('PUBLIC','NAMESPACE_ONLY') OR replica.visibility <> 'PUBLIC'
       OR original.namespace_id=replica.namespace_id OR original.slug<>replica.slug
       OR original.original_namespace_id IS NOT NULL OR original.source_skill_id IS NOT NULL
       OR original.pending_avatar_id IS NOT NULL OR replica.pending_avatar_id IS NOT NULL
       OR original.github_sync_managed OR replica.github_sync_managed
       OR replica.active_avatar_id IS NOT NULL
       OR replica.display_name IS DISTINCT FROM original.display_name
       OR replica.summary IS DISTINCT FROM original.summary
       OR EXISTS (SELECT 1 FROM skill WHERE source_skill_id=replica.id
              OR (source_skill_id=original.id AND id<>replica.id))
       OR EXISTS (SELECT 1 FROM skill_tag WHERE skill_id=replica.id)
       OR EXISTS (SELECT 1 FROM skill_label WHERE skill_id=replica.id)
       OR EXISTS (SELECT 1 FROM skill_report WHERE skill_id=replica.id)
       OR EXISTS (SELECT 1 FROM skill_ownership_transfer WHERE skill_id=replica.id)
       OR EXISTS (SELECT 1 FROM skill_avatar_candidate WHERE skill_id=replica.id)
       OR EXISTS (SELECT 1 FROM review_task WHERE skill_id=replica.id OR skill_version_id IN (
              SELECT id FROM skill_version WHERE skill_id=replica.id))
       OR EXISTS (SELECT 1 FROM skill_suite_bundle_member_result WHERE skill_id=replica.id OR skill_version_id IN (
              SELECT id FROM skill_version WHERE skill_id=replica.id))
       OR EXISTS (SELECT 1 FROM skill_draft WHERE submitted_skill_id=replica.id OR submitted_version_id IN (
              SELECT id FROM skill_version WHERE skill_id=replica.id))
       OR EXISTS (SELECT 1 FROM security_audit WHERE skill_version_id IN (SELECT id FROM skill_version WHERE skill_id=replica.id))
       OR EXISTS (SELECT 1 FROM scan_task_outbox WHERE version_id IN (SELECT id FROM skill_version WHERE skill_id=replica.id))
       OR EXISTS (SELECT 1 FROM promotion_request WHERE source_skill_id=replica.id)
       OR NOT EXISTS (SELECT 1 FROM skill_version s JOIN skill_version t ON t.version=s.version
              WHERE s.id=original.latest_version_id AND t.id=replica.latest_version_id)
       OR EXISTS (SELECT 1 FROM skill_version t LEFT JOIN skill_version s ON s.skill_id=original.id AND s.version=t.version
              WHERE t.skill_id=replica.id AND (s.id IS NULL OR t.status<>'PUBLISHED' OR s.status<>'PUBLISHED'
                OR NOT s.download_ready OR NOT t.download_ready OR s.yanked_at IS NOT NULL OR t.yanked_at IS NOT NULL
                OR t.file_count=0 OR t.file_count<>s.file_count
                OR t.file_count<>(SELECT count(*) FROM skill_file WHERE version_id=t.id)
                OR s.parsed_metadata_json IS DISTINCT FROM t.parsed_metadata_json
                OR s.manifest_json IS DISTINCT FROM t.manifest_json
                OR s.changelog IS DISTINCT FROM t.changelog)) THEN
        RAISE EXCEPTION 'Copy % requires manual reconciliation. No records changed.', replica.id;
    END IF;

    INSERT INTO skill_version_alias(legacy_version_id, legacy_skill_id, canonical_version_id)
        SELECT t.id, replica.id, s.id
        FROM skill_version t JOIN skill_version s ON s.skill_id=original.id AND s.version=t.version
        WHERE t.skill_id=replica.id;

    IF original.visibility='NAMESPACE_ONLY' THEN
        UPDATE skill_version s SET restricted_to_namespace_id=original.namespace_id
        WHERE s.skill_id=original.id AND s.status='PUBLISHED' AND NOT EXISTS (
            SELECT 1 FROM skill_version_alias a WHERE a.legacy_skill_id=replica.id AND a.canonical_version_id=s.id);
    END IF;

    INSERT INTO skill_version_stats(skill_version_id, skill_id, download_count, updated_at)
        SELECT a.canonical_version_id, original.id, stats.download_count, stats.updated_at
        FROM skill_version_stats stats JOIN skill_version_alias a ON a.legacy_version_id=stats.skill_version_id
        WHERE a.legacy_skill_id=replica.id
        ON CONFLICT (skill_version_id) DO UPDATE
        SET download_count=skill_version_stats.download_count+EXCLUDED.download_count,
            updated_at=greatest(skill_version_stats.updated_at, EXCLUDED.updated_at);

    UPDATE promotion_request p
        SET target_skill_id_snapshot=coalesce(p.target_skill_id_snapshot,replica.id),
            target_version_id_snapshot=coalesce(p.target_version_id_snapshot,p.target_version_id),
            target_skill_id=original.id,
            target_version_id=(SELECT a.canonical_version_id FROM skill_version_alias a
                               WHERE a.legacy_version_id=p.target_version_id)
        WHERE p.target_skill_id=replica.id;
    -- File records on the copy are identical. This transaction never deletes storage objects.
    UPDATE skill SET latest_version_id=NULL WHERE id=replica.id;
    DELETE FROM skill_file WHERE version_id IN (SELECT id FROM skill_version WHERE skill_id=replica.id);
    DELETE FROM skill_version WHERE skill_id=replica.id;
    IF EXISTS (SELECT 1 FROM skill_search_document WHERE skill_id=replica.id) THEN
        DELETE FROM skill_search_document WHERE skill_id=original.id;
        UPDATE skill_search_document SET skill_id=original.id WHERE skill_id=replica.id;
    ELSE
        UPDATE skill_search_document d SET namespace_id=replica.namespace_id,
            namespace_slug=(SELECT slug FROM namespace WHERE id=replica.namespace_id),
            visibility='PUBLIC' WHERE d.skill_id=original.id;
    END IF;
    DELETE FROM skill WHERE id=replica.id;
    UPDATE skill SET original_namespace_id=original.namespace_id, original_visibility=original.visibility,
        namespace_id=replica.namespace_id, visibility='PUBLIC',
        download_count=original.download_count+replica.download_count, updated_at=CURRENT_TIMESTAMP
        WHERE id=original.id;
    RAISE NOTICE 'Consolidated legacy skill % into skill %', replica.id, original.id;
END
$$;
COMMIT;

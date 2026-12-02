package com.iflytek.skillhub.service;

import com.iflytek.skillhub.domain.audit.AuditDetail;
import com.iflytek.skillhub.domain.audit.AuditLogService;
import com.iflytek.skillhub.domain.event.SkillPublishedEvent;
import com.iflytek.skillhub.domain.namespace.Namespace;
import com.iflytek.skillhub.domain.namespace.NamespaceRepository;
import com.iflytek.skillhub.domain.skill.GlobalSkillMoveService;
import com.iflytek.skillhub.domain.registry.RegistryMode;
import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import com.iflytek.skillhub.domain.skill.Skill;
import com.iflytek.skillhub.domain.skill.SkillFile;
import com.iflytek.skillhub.domain.skill.SkillFileRepository;
import com.iflytek.skillhub.domain.skill.SkillRepository;
import com.iflytek.skillhub.domain.skill.SkillVersion;
import com.iflytek.skillhub.domain.skill.SkillVersionRepository;
import com.iflytek.skillhub.domain.skill.SkillVersionStatus;
import com.iflytek.skillhub.domain.skill.SkillVisibility;
import com.iflytek.skillhub.storage.ObjectStorageService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.HashMap;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RegistryModeAppService {
    public enum SpaceContent { RETAIN, PUBLISH_GLOBAL }

    public record State(RegistryMode mode, long revision, String release) {}
    public record SkillImpact(long skillId, long versionId, String namespace, String slug, String version,
                              boolean eligible, String reason) {}
    public record Preview(State state, RegistryMode target, boolean downgrade, boolean singleSpaceTransition,
                          int reviews, int promotions, int joins, int invitations, int distributions,
                          List<SkillImpact> skills, List<String> conflicts, List<String> suites, String fingerprint) {}

    private final JdbcTemplate jdbc;
    private final NamespaceRepository namespaces;
    private final SkillRepository skills;
    private final GlobalSkillMoveService globalSkillMove;
    private final SkillVersionRepository versions;
    private final SkillFileRepository files;
    private final ObjectStorageService storage;
    private final AuditLogService audit;
    private final ApplicationEventPublisher events;
    private final com.iflytek.skillhub.domain.governance.GovernanceNotificationService notifications;
    private final String serviceVersion;

    public RegistryModeAppService(JdbcTemplate jdbc, NamespaceRepository namespaces, SkillRepository skills,
                                  SkillVersionRepository versions, SkillFileRepository files, ObjectStorageService storage,
                                  GlobalSkillMoveService globalSkillMove,
                                  AuditLogService audit, ApplicationEventPublisher events,
                                  com.iflytek.skillhub.domain.governance.GovernanceNotificationService notifications,
                                  @Value("${skillhub.observability.service-version:unknown}") String serviceVersion) {
        this.jdbc = jdbc;
        this.namespaces = namespaces;
        this.skills = skills;
        this.globalSkillMove = globalSkillMove;
        this.versions = versions;
        this.files = files;
        this.storage = storage;
        this.audit = audit;
        this.events = events;
        this.notifications = notifications;
        this.serviceVersion = serviceVersion;
    }

    public record Contribution(long id, String namespace, String slug, String version, String submitterName) {}

    public List<Contribution> contributions(String userId) {
        return jdbc.query("""
                SELECT r.id, n.slug AS namespace, s.slug, r.skill_version, submitter.display_name
                FROM review_task r
                JOIN skill s ON s.id=r.skill_id JOIN namespace n ON n.id=s.namespace_id
                LEFT JOIN user_account submitter ON submitter.id=r.submitted_by
                WHERE r.contribution_owner_id=? AND s.owner_id=?
                      AND r.status='PENDING' AND r.contribution_owner_approved_at IS NULL
                ORDER BY r.submitted_at, r.id
                """, (rs, i) -> new Contribution(rs.getLong("id"), rs.getString("namespace"),
                rs.getString("slug"), rs.getString("skill_version"), rs.getString("display_name")), userId, userId);
    }

    public record QueueHealth(long waitingOverDay, long withoutReviewer, long scanFailed) {}

    public QueueHealth queueHealth() {
        return jdbc.queryForObject("""
                WITH pending AS (
                    SELECT r.*, n.type AS namespace_type
                    FROM review_task r JOIN namespace n ON n.id=r.namespace_id
                    WHERE r.status='PENDING' AND (r.registry_mode IS DISTINCT FROM 'AGILE'
                        OR r.contribution_owner_id IS NOT NULL)
                )
                SELECT COUNT(*) FILTER (WHERE submitted_at < CURRENT_TIMESTAMP - INTERVAL '24 hours') AS older,
                    COUNT(*) FILTER (WHERE
                        (p.contribution_owner_id IS NOT NULL AND p.contribution_owner_approved_at IS NULL
                            AND NOT EXISTS (SELECT 1 FROM user_account owner
                                WHERE owner.id=p.contribution_owner_id AND owner.status='ACTIVE'))
                        OR ((p.contribution_owner_id IS NULL OR p.contribution_owner_approved_at IS NOT NULL)
                            AND NOT EXISTS (
                                SELECT 1 FROM namespace_member m JOIN user_account u ON u.id=m.user_id
                                WHERE p.namespace_type='TEAM' AND m.namespace_id=p.namespace_id
                                    AND m.role IN ('ADMIN','OWNER') AND u.status='ACTIVE'
                                    AND (u.id<>p.submitted_by OR p.registry_mode IS NULL)
                            ) AND NOT EXISTS (
                                SELECT 1 FROM user_role_binding b JOIN user_account u ON u.id=b.user_id
                                JOIN role r ON r.id=b.role_id
                                WHERE (p.namespace_type<>'TEAM' OR p.registry_mode IS NULL)
                                    AND u.status='ACTIVE' AND r.code IN ('SKILL_ADMIN','SUPER_ADMIN')
                                    AND (u.id<>p.submitted_by OR (p.registry_mode IS NULL AND r.code='SUPER_ADMIN'))
                            ))) AS without_reviewer,
                    (SELECT COUNT(*) FROM skill_version v JOIN skill s ON s.id=v.skill_id
                        JOIN namespace n ON n.id=s.namespace_id
                        WHERE v.status='SCAN_FAILED' AND (n.type='GLOBAL' OR NOT EXISTS (
                            SELECT 1 FROM registry_operating_mode WHERE mode IN ('AGILE','STANDARD')
                        ))) AS failed
                FROM pending p
                """, (rs, row) -> new QueueHealth(rs.getLong("older"), rs.getLong("without_reviewer"), rs.getLong("failed")));
    }

    public State state() {
        return state(false);
    }

    private State state(boolean lock) {
        return jdbc.queryForObject("SELECT mode, revision FROM registry_operating_mode WHERE id=1"
                + (lock ? " FOR UPDATE" : ""), (rs, i) -> {
                    String mode = rs.getString("mode");
                    return new State(mode == null ? null : RegistryMode.valueOf(mode), rs.getLong("revision"), serviceVersion);
                });
    }

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Preview preview(RegistryMode target) {
        return preview(state(), target);
    }

    private Preview preview(State state, RegistryMode target) {
        boolean downgrade = state.mode() == null ? target.singleSpace() : target.ordinal() < state.mode().ordinal();
        boolean single = target.singleSpace() && (state.mode() == null || !state.mode().singleSpace());
        List<SkillImpact> impact = single ? skillImpact() : List.of();
        List<String> conflicts = single ? conflicts(impact) : List.of();
        List<String> suites = single ? impactedSuites() : List.of();
        List<Long> reviewIds = downgrade ? ids("SELECT id FROM review_task WHERE status='PENDING' ORDER BY id") : List.of();
        List<Long> promotionIds = downgrade ? ids("SELECT id FROM promotion_request WHERE status='PENDING' ORDER BY id") : List.of();
        List<Long> joins = downgrade ? ids("SELECT id FROM registry_namespace_join_request WHERE status='PENDING' ORDER BY id") : List.of();
        List<Long> spaceTransfers = downgrade ? ids("""
                SELECT id FROM namespace_ownership_transfer WHERE status = 'PENDING'
                AND expires_at > CURRENT_TIMESTAMP ORDER BY id
                """) : List.of();
        List<String> invitationIds = downgrade ? jdbc.queryForList("""
                SELECT history_id FROM namespace_invitation WHERE consumed_at IS NULL
                AND expires_at > CURRENT_TIMESTAMP ORDER BY history_id
                """, String.class) : List.of();
        List<String> distributionIds = downgrade ? jdbc.queryForList("""
                SELECT operation_id FROM skill_suite_bundle_operation
                WHERE status IN ('RUNNING','WAITING_FOR_MEMBERS','BLOCKED_RETRYABLE') ORDER BY operation_id
                """, String.class) : List.of();
        String fingerprint = digest(List.of(state, target, impact, conflicts, suites, reviewIds, promotionIds, joins, spaceTransfers,
                invitationIds, distributionIds).toString());
        return new Preview(state, target, downgrade, single, reviewIds.size() + spaceTransfers.size(), promotionIds.size(), joins.size(),
                invitationIds.size(), distributionIds.size(), impact, conflicts, suites, fingerprint);
    }

    private List<SkillImpact> skillImpact() {
        return jdbc.query("""
                SELECT s.id, v.id AS version_id, n.slug AS namespace, s.slug, v.version,
                    CASE WHEN s.visibility = 'PRIVATE' THEN 'PRIVATE'
                         WHEN n.status <> 'ACTIVE' OR n.type = 'CATALOG' OR s.github_sync_managed THEN 'UNAVAILABLE'
                         WHEN s.source_skill_id IS NOT NULL OR EXISTS (
                            SELECT 1 FROM skill linked WHERE linked.source_skill_id=s.id) THEN 'LEGACY_LINKED'
                         WHEN s.slug LIKE '%--%' THEN 'INVALID_SLUG'
                         WHEN NOT v.download_ready THEN 'PACKAGE_UNAVAILABLE'
                         WHEN a.verdict IS DISTINCT FROM 'SAFE' OR a.is_safe IS DISTINCT FROM TRUE OR a.scanned_at IS NULL OR a.failure_reason IS NOT NULL
                         THEN 'SCAN_REQUIRED'
                    END AS reason
                FROM skill s JOIN namespace n ON n.id = s.namespace_id
                JOIN skill_version v ON v.id = s.latest_version_id
                LEFT JOIN LATERAL (
                    SELECT verdict, is_safe, scanned_at, failure_reason FROM security_audit
                    WHERE skill_version_id = v.id AND scanner_type = 'SKILL_SCANNER' AND deleted_at IS NULL
                    ORDER BY created_at DESC, id DESC LIMIT 1
                ) a ON TRUE
                WHERE n.type <> 'GLOBAL' AND n.status <> 'ARCHIVED' AND s.status='ACTIVE'
                    AND NOT s.hidden AND v.status='PUBLISHED'
                ORDER BY n.slug, s.slug, s.id
                """, (rs, i) -> new SkillImpact(rs.getLong("id"), rs.getLong("version_id"),
                rs.getString("namespace"), rs.getString("slug"), rs.getString("version"),
                rs.getString("reason") == null, rs.getString("reason")));
    }

    private List<String> conflicts(List<SkillImpact> impact) {
        Map<String, Integer> countBySlug = new HashMap<>();
        for (String slug : jdbc.queryForList("""
                SELECT s.slug FROM skill s JOIN namespace n ON n.id=s.namespace_id WHERE n.type='GLOBAL'
                """, String.class)) {
            countBySlug.merge(slug, 1, Integer::sum);
        }
        return impact.stream().filter(SkillImpact::eligible)
                .filter(skill -> countBySlug.merge(skill.slug(), 1, Integer::sum) > 1)
                .map(SkillImpact::slug).distinct().sorted().toList();
    }

    private List<String> impactedSuites() {
        return jdbc.queryForList("""
                SELECT n.slug || '/' || s.slug FROM skill_suite s
                JOIN namespace n ON n.id=s.namespace_id JOIN skill_suite_version v ON v.id=s.latest_version_id
                WHERE s.status='ACTIVE' AND v.status='PUBLISHED' AND (n.type <> 'GLOBAL' OR EXISTS (
                    SELECT 1 FROM skill_suite_version_member m
                    JOIN skill member ON member.id=m.skill_id
                    JOIN namespace mn ON mn.id=member.namespace_id
                    WHERE m.suite_version_id=v.id AND mn.type <> 'GLOBAL'
                )) ORDER BY n.slug, s.slug
                """, String.class);
    }

    @Transactional
    public State change(RegistryMode target, SpaceContent content, String fingerprint, String actor,
                        AuditRequestContext context) {
        State previous = state(true);
        if (previous.mode() == target) {
            return previous;
        }
        Preview preview = preview(previous, target);
        if (!preview.fingerprint().equals(fingerprint)) {
            throw new DomainConflictException("error.registry.mode.previewChanged");
        }
        List<Long> published = new ArrayList<>();
        if (preview.downgrade()) {
            cancelInFlight();
        }
        if (preview.singleSpaceTransition() && content == SpaceContent.PUBLISH_GLOBAL) {
            if (!preview.conflicts().isEmpty()) {
                throw new DomainConflictException("error.registry.mode.slugConflict");
            }
            if (preview.skills().stream().noneMatch(SkillImpact::eligible)) {
                throw new DomainConflictException("error.registry.mode.noEligibleSkills");
            }
            Namespace global = namespaces.findBySlug("global").orElseThrow();
            for (SkillImpact impact : preview.skills()) {
                if (impact.eligible()) {
                    published.add(publishGlobal(impact, global, actor));
                }
            }
        }
        jdbc.update("""
                UPDATE registry_operating_mode SET mode=?, revision=revision+1, changed_at=CURRENT_TIMESTAMP, changed_by=?
                WHERE id=1
                """, target.name(), actor);
        audit.record(actor, "REGISTRY_OPERATING_MODE_CHANGED", "REGISTRY_MODE", 1L,
                null, context.clientIp(), context.userAgent(), AuditDetail.builder()
                        .put("from", previous.mode() == null ? "LEGACY" : previous.mode().name())
                        .put("to", target.name()).put("spaceContent", content.name())
                        .put("cancelledReviews", preview.reviews()).put("cancelledPromotions", preview.promotions())
                        .put("cancelledJoinRequests", preview.joins()).put("revokedInvitations", preview.invitations())
                        .put("cancelledDistributions", preview.distributions()).put("publishedSkillIds", published)
                        .build());
        return state();
    }

    private void cancelInFlight() {
        List<String> affectedUsers = jdbc.queryForList("""
                SELECT submitted_by FROM review_task WHERE status='PENDING'
                UNION SELECT submitted_by FROM promotion_request WHERE status='PENDING'
                UNION SELECT applicant_id FROM registry_namespace_join_request WHERE status='PENDING'
                UNION SELECT owner_id FROM namespace_ownership_transfer WHERE status='PENDING' AND expires_at > CURRENT_TIMESTAMP
                UNION SELECT recipient_id FROM namespace_ownership_transfer WHERE status='PENDING' AND expires_at > CURRENT_TIMESTAMP
                UNION SELECT actor_id FROM skill_suite_bundle_operation
                    WHERE status IN ('RUNNING','WAITING_FOR_MEMBERS','BLOCKED_RETRYABLE')
                """, String.class);
        jdbc.update("""
                UPDATE security_audit SET scanned_at=CURRENT_TIMESTAMP, failure_reason='REGISTRY_MODE_CHANGED'
                WHERE scanned_at IS NULL AND skill_version_id IN (
                    SELECT skill_version_id FROM review_task WHERE status='PENDING' AND subject_type='SKILL_VERSION')
                """);
        jdbc.update("""
                UPDATE scan_task_outbox SET status='FAILED', next_attempt_at='infinity', lease_until=NULL,
                    last_error='REGISTRY_MODE_CHANGED', entity_version=entity_version+1, updated_at=CURRENT_TIMESTAMP
                WHERE status IN ('PENDING','SENDING') AND version_id IN (
                    SELECT skill_version_id FROM review_task WHERE status='PENDING' AND subject_type='SKILL_VERSION')
                """);
        jdbc.update("""
                UPDATE skill_version SET status='UPLOADED' WHERE status IN ('SCANNING','SCAN_FAILED','PENDING_REVIEW')
                AND id IN (SELECT skill_version_id FROM review_task WHERE status='PENDING'
                    AND subject_type='SKILL_VERSION')
                """);
        jdbc.update("""
                UPDATE skill_suite_version SET status='DRAFT' WHERE status='PENDING_REVIEW' AND id IN (
                    SELECT subject_version_id FROM review_task WHERE status='PENDING' AND subject_type='SUITE_VERSION')
                """);
        jdbc.update("""
                UPDATE skill SET pending_avatar_id=NULL WHERE pending_avatar_id IN (
                    SELECT avatar_candidate_id FROM review_task WHERE status='PENDING')
                """);
        jdbc.update("""
                UPDATE skill_avatar_candidate SET status='SUPERSEDED', discard_at=CURRENT_TIMESTAMP + INTERVAL '30 days'
                WHERE status='PENDING' AND id IN (
                    SELECT avatar_candidate_id FROM review_task WHERE status='PENDING')
                """);
        jdbc.update("""
                UPDATE review_task SET status='CANCELLED', reviewed_at=CURRENT_TIMESTAMP, version=version+1
                WHERE status='PENDING'
                """);
        jdbc.update("""
                UPDATE promotion_request SET status='CANCELLED', reviewed_at=CURRENT_TIMESTAMP, version=version+1
                WHERE status='PENDING'
                """);
        jdbc.update("""
                UPDATE registry_namespace_join_request SET status='CANCELLED', decided_at=CURRENT_TIMESTAMP
                WHERE status='PENDING'
                """);
        jdbc.update("""
                UPDATE skill_ownership_transfer SET status = 'CANCELLED', decided_at = CURRENT_TIMESTAMP
                WHERE status IN ('AWAITING_OWNER', 'AWAITING_RECIPIENT') AND expires_at > CURRENT_TIMESTAMP
                """);
        jdbc.update("""
                UPDATE namespace_ownership_transfer SET status = 'CANCELLED', decided_at = CURRENT_TIMESTAMP
                WHERE status = 'PENDING' AND expires_at > CURRENT_TIMESTAMP
                """);
        jdbc.update("""
                WITH revoked AS (DELETE FROM namespace_invitation WHERE consumed_at IS NULL RETURNING history_id)
                UPDATE namespace_invitation_history SET ended_reason='REVOKED', ended_at=CURRENT_TIMESTAMP
                WHERE id IN (SELECT history_id FROM revoked)
                """);
        jdbc.update("""
                UPDATE skill_suite_bundle_operation SET status='CANCELLED', reservation_active=FALSE,
                    failure_code='REGISTRY_MODE_CHANGED', completed_at=CURRENT_TIMESTAMP,
                    updated_at=CURRENT_TIMESTAMP, lock_version=lock_version+1
                WHERE status IN ('RUNNING','WAITING_FOR_MEMBERS','BLOCKED_RETRYABLE')
                """);
        jdbc.update("""
                UPDATE skill_suite_bundle_preview SET status='CANCELLED', lock_version=lock_version+1
                WHERE status='PREVIEW_READY'
                """);
        for (String userId : affectedUsers) {
            notifications.notifyUser(userId, "REVIEW", "REGISTRY_MODE", 1L,
                    "Operating mode changed", AuditDetail.of("status", "CANCELLED"));
        }
    }

    private long publishGlobal(SkillImpact impact, Namespace global, String actor) {
        Skill source = skills.findLockedById(impact.skillId()).orElseThrow();
        SkillVersion sourceVersion = versions.findByIdForUpdate(impact.versionId()).orElseThrow();
        if (!java.util.Objects.equals(source.getLatestVersionId(), sourceVersion.getId()) || source.isHidden()
                || source.getStatus() != com.iflytek.skillhub.domain.skill.SkillStatus.ACTIVE
                || source.getVisibility() == SkillVisibility.PRIVATE || !sourceVersion.isDownloadReady()
                || sourceVersion.getStatus() != SkillVersionStatus.PUBLISHED) {
            throw new DomainConflictException("error.registry.mode.previewChanged");
        }
        List<SkillFile> sourceFiles = files.findByVersionId(sourceVersion.getId());
        if (sourceFiles.isEmpty() || sourceFiles.size() != sourceVersion.getFileCount()
                || sourceFiles.stream().anyMatch(file -> !storage.exists(file.getStorageKey()))) {
            throw new DomainConflictException("error.registry.mode.packageUnavailable", impact.slug());
        }
        Namespace original = namespaces.findById(source.getNamespaceId()).orElseThrow();
        Skill moved = globalSkillMove.move(source.getId(), sourceVersion.getId(), original, global, actor, null);
        events.publishEvent(new SkillPublishedEvent(moved.getId(), sourceVersion.getId(), actor));
        return moved.getId();
    }

    private List<Long> ids(String sql) {
        return jdbc.queryForList(sql, Long.class);
    }

    private static String digest(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }
}

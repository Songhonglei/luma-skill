package com.iflytek.skillhub.domain.skill;

import com.iflytek.skillhub.domain.namespace.Namespace;
import com.iflytek.skillhub.domain.namespace.NamespaceStatus;
import com.iflytek.skillhub.domain.namespace.NamespaceType;
import com.iflytek.skillhub.domain.shared.exception.DomainBadRequestException;
import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import com.iflytek.skillhub.domain.shared.exception.DomainNotFoundException;
import jakarta.persistence.EntityManager;
import java.util.Objects;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Moves the canonical aggregate while preserving existing IDs and package paths. */
@Service
public class GlobalSkillMoveService {
    private final SkillRepository skills;
    private final SkillVersionRepository versions;
    private final EntityManager entityManager;

    public GlobalSkillMoveService(SkillRepository skills, SkillVersionRepository versions, EntityManager entityManager) {
        this.skills = skills;
        this.versions = versions;
        this.entityManager = entityManager;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public Skill move(Long skillId, Long versionId, Namespace source, Namespace global, String actor,
                      Long approvedPromotionId) {
        Skill skill = skills.findLockedById(skillId)
                .orElseThrow(() -> new DomainNotFoundException("skill.not_found", skillId));
        SkillVersion version = versions.findByIdForUpdate(versionId)
                .orElseThrow(() -> new DomainNotFoundException("skill_version.not_found", versionId));
        if (!Objects.equals(skill.getNamespaceId(), source.getId())
                || source.getStatus() != NamespaceStatus.ACTIVE || source.getType() == NamespaceType.CATALOG
                || global.getType() != NamespaceType.GLOBAL || global.getStatus() != NamespaceStatus.ACTIVE
                || source.getType() == NamespaceType.GLOBAL
                || skill.getStatus() != SkillStatus.ACTIVE || skill.isHidden() || skill.isGithubSyncManaged()
                || skill.getVisibility() == SkillVisibility.PRIVATE || skill.getSourceSkillId() != null
                || skill.getSlug().contains("--")) {
            throw new DomainConflictException("promotion.move.source_unavailable");
        }
        if (!Objects.equals(skill.getLatestVersionId(), versionId)
                || !Objects.equals(version.getSkillId(), skillId)
                || !SkillInstallability.isInstallableVersion(version)) {
            throw new DomainConflictException("promotion.move.current_version_required");
        }
        assertNoWorkInFlight(skill, source, approvedPromotionId);
        if (!skills.findByNamespaceIdAndSlug(global.getId(), skill.getSlug()).isEmpty()
                || !skills.findByNamespaceIdAndSlug(source.getId(), skill.getSlug()).stream()
                        .allMatch(other -> Objects.equals(other.getId(), skillId))) {
            throw new DomainBadRequestException("promotion.target_skill_conflict", skill.getSlug());
        }
        if (skill.getVisibility() == SkillVisibility.NAMESPACE_ONLY) {
            for (SkillVersion historical : versions.findBySkillIdAndStatus(skillId, SkillVersionStatus.PUBLISHED)) {
                if (!Objects.equals(historical.getId(), versionId)) {
                    historical.restrictToNamespace(source.getId());
                }
            }
        }
        skill.moveToGlobal(global.getId(), actor);
        skills.save(skill);
        try {
            skills.flush();
        } catch (DataIntegrityViolationException exception) {
            throw new DomainBadRequestException("promotion.target_skill_conflict", skill.getSlug());
        }
        return skill;
    }

    private void assertNoWorkInFlight(Skill skill, Namespace source, Long approvedPromotionId) {
        // The references span several aggregates. Run after locking Skill and before it changes space.
        if (skill.getPendingAvatarId() != null || Boolean.TRUE.equals(entityManager.createNativeQuery("""
                SELECT
                    EXISTS (SELECT 1 FROM skill WHERE source_skill_id = :skill)
                    OR EXISTS (SELECT 1 FROM skill_version WHERE skill_id = :skill AND status IN ('SCANNING','PENDING_REVIEW'))
                    OR EXISTS (SELECT 1 FROM security_audit a JOIN skill_version v ON v.id=a.skill_version_id
                               WHERE v.skill_id=:skill AND a.deleted_at IS NULL AND a.scanned_at IS NULL)
                    OR EXISTS (SELECT 1 FROM review_task WHERE skill_id = :skill AND status = 'PENDING')
                    OR EXISTS (SELECT 1 FROM promotion_request WHERE source_skill_id = :skill
                               AND status = 'PENDING' AND id <> :approval)
                    OR EXISTS (SELECT 1 FROM promotion_revocation_request WHERE source_skill_id = :skill AND status = 'PENDING')
                    OR EXISTS (SELECT 1 FROM skill_ownership_transfer WHERE skill_id = :skill
                               AND status IN ('AWAITING_OWNER','AWAITING_RECIPIENT') AND expires_at > CURRENT_TIMESTAMP)
                    OR EXISTS (
                        SELECT 1 FROM skill_suite_bundle_member_result m
                        JOIN skill_suite_bundle_operation o ON o.operation_id=m.operation_id
                        WHERE m.namespace_slug=:space AND m.skill_slug=:slug
                          AND o.status IN ('RUNNING','WAITING_FOR_MEMBERS','BLOCKED_RETRYABLE'))
                """).setParameter("skill", skill.getId()).setParameter("approval",
                        approvedPromotionId == null ? 0L : approvedPromotionId)
                .setParameter("space", source.getSlug()).setParameter("slug", skill.getSlug()).getSingleResult())) {
            throw new DomainConflictException("promotion.move.in_flight");
        }
    }
}

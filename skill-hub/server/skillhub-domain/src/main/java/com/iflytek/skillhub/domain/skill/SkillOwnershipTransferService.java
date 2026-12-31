package com.iflytek.skillhub.domain.skill;

import com.iflytek.skillhub.domain.audit.AuditDetail;
import com.iflytek.skillhub.domain.audit.AuditLogService;
import com.iflytek.skillhub.domain.event.SkillOwnershipChangedEvent;
import com.iflytek.skillhub.domain.event.SkillTransferNotice;
import com.iflytek.skillhub.domain.namespace.*;
import com.iflytek.skillhub.domain.registry.RegistryMode;
import com.iflytek.skillhub.domain.registry.RegistryModePolicy;
import com.iflytek.skillhub.domain.shared.exception.DomainBadRequestException;
import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.domain.shared.exception.DomainNotFoundException;
import com.iflytek.skillhub.domain.user.UserAccount;
import com.iflytek.skillhub.domain.user.UserAccountRepository;
import com.iflytek.skillhub.domain.user.UserStatus;
import com.iflytek.skillhub.domain.user.OffboardingPolicy;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import static com.iflytek.skillhub.domain.skill.SkillOwnershipTransfer.Status.*;

@Service
public class SkillOwnershipTransferService {
    public enum Decision { APPROVE, ACCEPT, DECLINE, CANCEL }
    public enum View { OUTGOING, INCOMING }
    public enum Filter { PENDING, APPROVED, REJECTED, CANCELLED }

    public record SkillTransferCandidate(String userId, String displayName) {}
    public record SkillTransferCandidateSearch(boolean recovery, List<SkillTransferCandidate> candidates) {}
    public record SkillTransferEntry(long id, long skillId, String namespace, String slug, String skillName,
                        SkillVisibility visibility, String requesterName, String originalOwnerName,
                        String recipientName, boolean recovery, SkillOwnershipTransfer.Status status,
                        List<Decision> actions, Instant expiresAt) {}

    @PersistenceContext
    private EntityManager em;

    private final SkillRepository skills;
    private final NamespaceRepository namespaces;
    private final NamespaceMemberRepository members;
    private final UserAccountRepository users;
    private final RegistryModePolicy modes;
    private final AuditLogService audit;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    public SkillOwnershipTransferService(SkillRepository skills, NamespaceRepository namespaces,
            NamespaceMemberRepository members, UserAccountRepository users, RegistryModePolicy modes,
            AuditLogService audit, ApplicationEventPublisher events, Clock clock) {
        this.skills = skills;
        this.namespaces = namespaces;
        this.members = members;
        this.users = users;
        this.modes = modes;
        this.audit = audit;
        this.events = events;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public SkillTransferCandidateSearch candidates(long skillId, String actor, String query) {
        Skill skill = requireSkill(skillId);
        Namespace space = namespaces.findById(skill.getNamespaceId()).orElseThrow(this::unavailable);
        assertResource(skill, space, modes.current());
        assertInitiator(skill, space, actor);
        boolean recovery = !actor.equals(skill.getOwnerId()) && !ownerAvailable(skill, space);
        String keyword = query.strip();
        if (keyword.isEmpty()) {
            return new SkillTransferCandidateSearch(recovery, List.of());
        }
        var candidates = users.search(keyword, UserStatus.ACTIVE, PageRequest.of(0, 50)).stream()
                .filter(user -> eligibleRecipient(user, skill, space))
                .limit(10)
                .map(user -> new SkillTransferCandidate(user.getId(), user.getDisplayName()))
                .toList();
        return new SkillTransferCandidateSearch(recovery, candidates);
    }

    @Transactional
    public SkillTransferEntry submit(long skillId, String actor, String expectedOwner, String recipient, String reason) {
        return submit(skillId, actor, expectedOwner, recipient, reason, false);
    }

    @Transactional
    public SkillTransferEntry handover(long skillId, String actor, String owner, String recipient, String reason) {
        return submit(skillId, actor, owner, recipient, reason, true);
    }

    private SkillTransferEntry submit(long skillId, String actor, String expectedOwner, String recipient,
                                      String reason, boolean offboarding) {
        RegistryMode mode = modes.forMutation();
        Skill snapshot = requireSkill(skillId);
        LockedResource resource = lockResource(snapshot, actor, expectedOwner, recipient);
        Skill skill = resource.skill();
        Namespace space = resource.namespace();
        assertResource(skill, space, mode);
        if (offboarding) OffboardingPolicy.require(em, actor, expectedOwner, recipient);
        else assertInitiator(skill, space, actor);
        if (!expectedOwner.equals(skill.getOwnerId())) {
            throw conflict("error.skillTransfer.ownerChanged");
        }
        assertRecipient(skill, space, recipient);
        boolean recovery = !actor.equals(expectedOwner) && !ownerAvailable(skill, space);
        String note = recovery && reason != null ? reason.strip() : null;
        if (recovery && (note == null || note.isEmpty())) {
            throw new DomainBadRequestException("error.skillTransfer.reasonRequired");
        }

        assertReady(skill, space);
        Instant now = clock.instant();
        em.createQuery("""
                UPDATE SkillOwnershipTransfer t SET t.status = :expired, t.decidedAt = :now
                WHERE t.skillId = :skill AND t.status IN (:waiting) AND t.expiresAt <= :now
                """).setParameter("expired", EXPIRED).setParameter("now", now)
                .setParameter("skill", skillId).setParameter("waiting", List.of(AWAITING_OWNER, AWAITING_RECIPIENT))
                .executeUpdate();
        boolean pending = !em.createQuery("""
                SELECT t.id FROM SkillOwnershipTransfer t WHERE t.skillId = :skill AND t.status IN (:waiting)
                """, Long.class).setParameter("skill", skillId)
                .setParameter("waiting", List.of(AWAITING_OWNER, AWAITING_RECIPIENT))
                .setMaxResults(1).getResultList().isEmpty();
        if (pending) {
            throw conflict("error.skillTransfer.pending");
        }
        SkillOwnershipTransfer transfer = new SkillOwnershipTransfer(skill, space, actor, recipient, recovery, note, now);
        transfer.offboarding = offboarding;
        em.persist(transfer);
        audit(transfer, actor);
        send(transfer, transfer.status == AWAITING_OWNER ? expectedOwner : recipient);
        return entry(transfer, actor, now);
    }

    @Transactional(readOnly = true)
    public List<SkillTransferEntry> list(String actor, int page, View view, Filter filter, String query, String namespace) {
        Instant now = clock.instant();
        var waiting = List.of(AWAITING_OWNER, AWAITING_RECIPIENT);
        var statuses = filter == null ? List.of(SkillOwnershipTransfer.Status.values()) : switch (filter) {
            case PENDING -> waiting;
            case APPROVED -> List.of(ACCEPTED);
            case REJECTED -> List.of(DECLINED);
            case CANCELLED -> List.of(CANCELLED, EXPIRED, AWAITING_OWNER, AWAITING_RECIPIENT);
        };
        return em.createQuery("""
                SELECT t FROM SkillOwnershipTransfer t
                WHERE ((:outgoing = true AND t.requesterId = :actor)
                    OR (:incoming = true AND (t.originalOwnerId = :actor AND t.requesterId <> :actor
                        OR t.recipientVisible = true AND t.recipientId = :actor)))
                  AND t.status IN (:statuses)
                  AND (:pending = false OR t.expiresAt > :now)
                  AND (:cancelled = false OR t.status NOT IN (:waiting) OR t.expiresAt <= :now)
                  AND (:namespace = '' OR t.namespaceSlug = :namespace)
                  AND (:query = '' OR locate(lower(:query), lower(t.skillName)) > 0
                    OR locate(lower(:query), lower(concat('@', t.namespaceSlug, '/', t.skillSlug))) > 0)
                ORDER BY CASE WHEN t.status IN (:waiting) AND t.expiresAt > :now THEN 0 ELSE 1 END, t.id DESC
                """, SkillOwnershipTransfer.class)
                .setParameter("actor", actor).setParameter("now", now)
                .setParameter("outgoing", view != View.INCOMING).setParameter("incoming", view != View.OUTGOING)
                .setParameter("statuses", statuses).setParameter("pending", filter == Filter.PENDING)
                .setParameter("cancelled", filter == Filter.CANCELLED)
                .setParameter("namespace", namespace).setParameter("query", query)
                .setParameter("waiting", waiting)
                .setFirstResult(page * 20).setMaxResults(21).getResultList().stream()
                .map(transfer -> entry(transfer, actor, now)).toList();
    }

    @Transactional(readOnly = true)
    public SkillTransferEntry get(long id, String actor) {
        return get(id, actor, null);
    }

    @Transactional(readOnly = true)
    public SkillTransferEntry get(long id, String actor, View view) {
        SkillOwnershipTransfer transfer = requireTransfer(id, actor);
        boolean outgoing = transfer.requesterId.equals(actor);
        boolean incoming = (transfer.originalOwnerId.equals(actor) && !outgoing)
                || (transfer.recipientVisible && transfer.recipientId.equals(actor));
        if ((view == View.OUTGOING && !outgoing) || (view == View.INCOMING && !incoming)) {
            throw new DomainNotFoundException("error.skillTransfer.notFound");
        }
        return entry(transfer, actor, clock.instant());
    }

    @Transactional
    public SkillTransferEntry decide(long id, String actor, Decision action) {
        RegistryMode mode = modes.forMutation();
        SkillOwnershipTransfer transfer = requireTransfer(id, actor);
        if (action == Decision.CANCEL || action == Decision.DECLINE) {
            // Also allow closing an offer after the underlying skill was removed.
            em.refresh(transfer, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
            Instant now = clock.instant();
            assertAction(transfer, actor, action, now);
            transfer.changeStatus(action == Decision.CANCEL ? CANCELLED : DECLINED, now);
            audit(transfer, actor);
            notifyResult(transfer, actor);
            return entry(transfer, actor, now);
        }
        if (transfer.status == ACCEPTED && action == Decision.ACCEPT && transfer.recipientId.equals(actor)) {
            return entry(transfer, actor, clock.instant());
        }
        assertAction(transfer, actor, action, clock.instant());
        LockedResource resource = lockResource(requireSkill(transfer.skillId),
                transfer.requesterId, transfer.originalOwnerId, transfer.recipientId);
        em.refresh(transfer, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        Instant now = clock.instant();
        if (transfer.status == ACCEPTED && action == Decision.ACCEPT && transfer.recipientId.equals(actor)) {
            return entry(transfer, actor, now);
        }
        assertAction(transfer, actor, action, now);
        Skill skill = resource.skill();
        Namespace space = resource.namespace();
        assertResource(skill, space, mode);
        if (!transfer.originalOwnerId.equals(skill.getOwnerId()) || !transfer.namespaceId.equals(skill.getNamespaceId())
                || transfer.visibility != skill.getVisibility()) {
            throw conflict("error.skillTransfer.ownerChanged");
        }
        if (transfer.offboarding) {
            OffboardingPolicy.require(em, transfer.requesterId, transfer.originalOwnerId, transfer.recipientId);
        } else {
            assertInitiator(skill, space, transfer.requesterId);
        }
        if (transfer.recovery == ownerAvailable(skill, space)) {
            throw conflict("error.skillTransfer.eligibilityChanged");
        }
        assertRecipient(skill, space, transfer.recipientId);
        assertReady(skill, space);
        if (action == Decision.APPROVE) {
            transfer.changeStatus(AWAITING_RECIPIENT, now);
            send(transfer, transfer.recipientId);
        } else {
            skill.transferOwnership(transfer.recipientId, actor);
            transfer.changeStatus(ACCEPTED, now);
            events.publishEvent(new SkillOwnershipChangedEvent(skill.getId()));
            notifyResult(transfer, actor);
        }
        audit(transfer, actor);
        return entry(transfer, actor, now);
    }

    private LockedResource lockResource(Skill snapshot, String... participants) {
        Stream.of(participants).distinct().sorted().forEach(users::findLockedFreshById);
        Namespace space = namespaces.findLockedById(snapshot.getNamespaceId()).orElseThrow(this::unavailable);
        Skill skill = skills.findLockedById(snapshot.getId()).orElseThrow(this::unavailable);
        em.refresh(skill);
        if (!space.getId().equals(skill.getNamespaceId())) {
            throw conflict("error.skillTransfer.ownerChanged");
        }
        return new LockedResource(skill, space);
    }

    private record LockedResource(Skill skill, Namespace namespace) {}

    private void assertResource(Skill skill, Namespace space, RegistryMode mode) {
        RegistryModePolicy.requireNamespace(mode, space.getType());
        if (space.getStatus() != NamespaceStatus.ACTIVE || space.getType() == NamespaceType.CATALOG
                || skill.getStatus() != SkillStatus.ACTIVE || skill.isHidden() || skill.isGithubSyncManaged()) {
            throw new DomainForbiddenException("error.skillTransfer.unavailable");
        }
    }

    private void assertInitiator(Skill skill, Namespace space, String actor) {
        boolean owner = skill.getOwnerId().equals(actor);
        boolean eligible = owner ? isMember(space, actor)
                : space.getType() == NamespaceType.TEAM && memberRole(space, actor) == NamespaceRole.OWNER;
        if (!eligible || !activeUser(actor)) {
            throw new DomainForbiddenException("error.skillTransfer.permission");
        }
    }

    private NamespaceRole memberRole(Namespace space, String actor) {
        return members.findByNamespaceIdAndUserId(space.getId(), actor).map(NamespaceMember::getRole).orElse(null);
    }

    private boolean isMember(Namespace space, String actor) {
        return space.getType() == NamespaceType.GLOBAL || memberRole(space, actor) != null;
    }

    private boolean activeUser(String actor) {
        return users.findById(actor).filter(UserAccount::isActive).filter(user -> !user.isSystemAccount()).isPresent();
    }

    private boolean ownerAvailable(Skill skill, Namespace space) {
        return activeUser(skill.getOwnerId()) && isMember(space, skill.getOwnerId());
    }

    private boolean eligibleRecipient(UserAccount user, Skill skill, Namespace space) {
        return user.isActive() && !user.isSystemAccount() && !skill.getOwnerId().equals(user.getId())
                && isMember(space, user.getId());
    }

    private void assertRecipient(Skill skill, Namespace space, String recipient) {
        if (users.findById(recipient).filter(user -> eligibleRecipient(user, skill, space)).isEmpty()) {
            throw new DomainBadRequestException("error.skillTransfer.recipient");
        }
    }

    private void assertReady(Skill skill, Namespace space) {
        if (skills.findByNamespaceIdAndSlug(space.getId(), skill.getSlug()).stream()
                .anyMatch(other -> !Objects.equals(other.getId(), skill.getId()))) {
            throw conflict("error.skillTransfer.slugConflict");
        }
        Object linked = em.createNativeQuery("""
                SELECT count(*) FROM skill WHERE source_skill_id = :skill AND id <> :skill
                """).setParameter("skill", skill.getId()).getSingleResult();
        if (skill.getSourceSkillId() != null || ((Number) linked).longValue() > 0) {
            throw conflict("error.skillTransfer.linked");
        }
        boolean busy = skill.getPendingAvatarId() != null || Boolean.TRUE.equals(em.createNativeQuery("""
                SELECT
                    EXISTS (SELECT 1 FROM skill_version WHERE skill_id = :skill AND status IN ('SCANNING', 'PENDING_REVIEW'))
                    OR EXISTS (
                        SELECT 1 FROM security_audit a JOIN skill_version v ON v.id = a.skill_version_id
                        WHERE v.skill_id = :skill AND a.deleted_at IS NULL AND a.scanned_at IS NULL
                    )
                    OR EXISTS (SELECT 1 FROM review_task WHERE skill_id = :skill AND status = 'PENDING')
                    OR EXISTS (SELECT 1 FROM promotion_request WHERE source_skill_id = :skill AND status = 'PENDING')
                    OR EXISTS (SELECT 1 FROM promotion_revocation_request WHERE source_skill_id = :skill AND status = 'PENDING')
                    OR EXISTS (
                        SELECT 1 FROM skill_suite_bundle_member_result m
                        JOIN skill_suite_bundle_operation o ON o.operation_id = m.operation_id
                        WHERE m.namespace_slug = :space AND m.skill_slug = :slug
                          AND o.status IN ('RUNNING','WAITING_FOR_MEMBERS','BLOCKED_RETRYABLE')
                    )
                """).setParameter("skill", skill.getId()).setParameter("space", space.getSlug())
                .setParameter("slug", skill.getSlug()).getSingleResult());
        if (busy) {
            throw conflict("error.skillTransfer.inFlight");
        }
    }

    private List<Decision> actions(SkillOwnershipTransfer transfer, String actor, Instant now) {
        var status = transfer.effectiveStatus(now);
        if (!status.pending()) {
            return List.of();
        }
        if (status == AWAITING_OWNER && actor.equals(transfer.originalOwnerId)) {
            return List.of(Decision.DECLINE, Decision.APPROVE);
        }
        if (status == AWAITING_RECIPIENT && actor.equals(transfer.recipientId)) {
            return actor.equals(transfer.requesterId)
                    ? List.of(Decision.CANCEL, Decision.ACCEPT)
                    : List.of(Decision.DECLINE, Decision.ACCEPT);
        }
        return actor.equals(transfer.requesterId) ? List.of(Decision.CANCEL) : List.of();
    }

    private void assertAction(SkillOwnershipTransfer transfer, String actor, Decision action, Instant now) {
        if (!transfer.effectiveStatus(now).pending()) {
            throw conflict("error.skillTransfer.closed");
        }
        if (!actions(transfer, actor, now).contains(action)) {
            throw new DomainForbiddenException("error.skillTransfer.permission");
        }
    }

    private SkillOwnershipTransfer requireTransfer(long id, String actor) {
        SkillOwnershipTransfer transfer = em.find(SkillOwnershipTransfer.class, id);
        if (transfer == null || !transfer.involves(actor)) {
            throw new DomainNotFoundException("error.skillTransfer.notFound");
        }
        return transfer;
    }

    private Skill requireSkill(long id) {
        return skills.findById(id).orElseThrow(this::unavailable);
    }

    private SkillTransferEntry entry(SkillOwnershipTransfer transfer, String actor, Instant now) {
        return new SkillTransferEntry(transfer.id, transfer.skillId, transfer.namespaceSlug, transfer.skillSlug,
                transfer.skillName, transfer.visibility, name(transfer.requesterId), name(transfer.originalOwnerId),
                name(transfer.recipientId), transfer.recovery, transfer.effectiveStatus(now),
                actions(transfer, actor, now), transfer.expiresAt);
    }

    private String name(String userId) {
        return users.findById(userId).map(UserAccount::getDisplayName).orElse(userId);
    }

    private void audit(SkillOwnershipTransfer transfer, String actor) {
        var detail = AuditDetail.builder().put("request", transfer.id).put("from", transfer.originalOwnerId)
                .put("to", transfer.recipientId).put("status", transfer.status.name());
        if (transfer.recovery) {
            detail.put("reason", transfer.reason).put("offboarding", transfer.offboarding)
                    .put("requester", transfer.requesterId);
        }
        audit.record(actor, "SKILL_OWNERSHIP_TRANSFER", "SKILL", transfer.skillId, null, null, null, detail.build());
    }

    private void notifyResult(SkillOwnershipTransfer transfer, String actor) {
        Stream.of(transfer.requesterId, transfer.originalOwnerId, transfer.recipientId)
                .filter(id -> transfer.involves(id))
                .distinct().filter(id -> !id.equals(actor)).forEach(id -> send(transfer, id));
    }

    private void send(SkillOwnershipTransfer transfer, String recipient) {
        events.publishEvent(new SkillTransferNotice(transfer.id, recipient, transfer.status.name(), transfer.requesterId.equals(recipient)));
    }

    private DomainNotFoundException unavailable() {
        return new DomainNotFoundException("error.skillTransfer.unavailable");
    }

    private DomainConflictException conflict(String key) {
        return new DomainConflictException(key);
    }
}

package com.iflytek.skillhub.domain.namespace;

import com.iflytek.skillhub.domain.audit.AuditDetail;
import com.iflytek.skillhub.domain.audit.AuditLogService;
import com.iflytek.skillhub.domain.event.NamespaceTransferNotice;
import com.iflytek.skillhub.domain.registry.RegistryModePolicy;
import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.domain.shared.exception.DomainNotFoundException;
import com.iflytek.skillhub.domain.user.UserAccount;
import com.iflytek.skillhub.domain.user.UserAccountRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.stream.Stream;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import static com.iflytek.skillhub.domain.namespace.NamespaceOwnershipTransfer.Status.*;

@Service
public class NamespaceOwnershipTransferService {
    public enum View { INCOMING, OUTGOING }
    public enum Decision { ACCEPT, DECLINE, CANCEL }
    public enum Filter { ALL, PENDING, APPROVED, REJECTED, CANCELLED }

    public record NamespaceTransferEntry(long id, String namespace, String spaceName,
            String originalOwnerName, String recipientName, NamespaceOwnershipTransfer.Status status,
            List<Decision> actions, Instant expiresAt) {}

    @PersistenceContext
    private EntityManager em;
    private final NamespaceRepository namespaces;
    private final NamespaceAccessPolicy access;
    private final NamespaceMemberService membership;
    private final UserAccountRepository users;
    private final RegistryModePolicy modes;
    private final AuditLogService audit;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    public NamespaceOwnershipTransferService(NamespaceRepository namespaces, NamespaceAccessPolicy access,
            NamespaceMemberService membership, UserAccountRepository users, RegistryModePolicy modes,
            AuditLogService audit, ApplicationEventPublisher events, Clock clock) {
        this.namespaces = namespaces;
        this.access = access;
        this.membership = membership;
        this.users = users;
        this.modes = modes;
        this.audit = audit;
        this.events = events;
        this.clock = clock;
    }

    @Transactional
    public NamespaceTransferEntry submit(String slug, String owner, String recipient) {
        RegistryModePolicy.requireNamespace(modes.forMutation(), NamespaceType.TEAM);
        if (owner.equals(recipient)) {
            throw conflict("error.namespaceTransfer.recipient");
        }
        lockUsers(owner, recipient);
        Long spaceId = namespaces.findIdBySlug(slug).orElseThrow(this::unavailable);
        Namespace space = namespaces.findLockedById(spaceId).orElseThrow(this::unavailable);
        if (!isOwner(spaceId, owner)) {
            throw new DomainForbiddenException("error.namespaceTransfer.owner");
        }
        if (!access.canTransferOwnership(space)) {
            throw new DomainConflictException("error.namespace.readonly", space.getSlug());
        }
        if (!isRecipient(spaceId, recipient)) {
            throw conflict("error.namespaceTransfer.recipient");
        }

        Instant now = clock.instant();
        List<NamespaceOwnershipTransfer> pending = em.createQuery("""
                SELECT t FROM NamespaceOwnershipTransfer t WHERE t.namespaceId = :id AND t.status = :pending
                """, NamespaceOwnershipTransfer.class).setParameter("id", spaceId)
                .setParameter("pending", PENDING).getResultList();
        for (NamespaceOwnershipTransfer current : pending) {
            if (current.effectiveStatus(now) == EXPIRED) {
                current.close(EXPIRED, now);
            } else if (!current.ownerId.equals(owner) || !isRecipient(spaceId, current.recipientId)) {
                current.close(CANCELLED, now);
            } else {
                throw conflict("error.namespaceTransfer.pending");
            }
        }
        em.flush();
        var transfer = new NamespaceOwnershipTransfer(space, owner, recipient, now);
        em.persist(transfer);
        record(transfer, owner);
        return entry(transfer, View.OUTGOING, now);
    }

    @Transactional(readOnly = true)
    public List<NamespaceTransferEntry> list(String actor, View view, Filter filter, int offset, String q, String scope) {
        Instant now = clock.instant();
        String party = view == View.OUTGOING ? "t.ownerId" : "t.recipientId";
        return em.createQuery("""
                SELECT t FROM NamespaceOwnershipTransfer t
                WHERE %s = :actor
                    AND (:scope = '' OR t.namespaceSlug = :scope)
                    AND (locate(lower(:q), lower(t.namespaceSlug)) > 0 OR locate(lower(:q), lower(t.namespaceName)) > 0 OR :q = '')
                    AND (:filter = 'ALL' OR (:filter = 'PENDING' AND t.status = :pending AND t.expiresAt > :now)
                        OR (:filter = 'APPROVED' AND t.status = :accepted)
                        OR (:filter = 'REJECTED' AND t.status = :declined)
                        OR (:filter = 'CANCELLED' AND (t.status IN (:cancelled, :expired)
                            OR (t.status = :pending AND t.expiresAt <= :now))))
                ORDER BY t.id DESC
                """.formatted(party), NamespaceOwnershipTransfer.class)
                .setParameter("actor", actor).setParameter("scope", scope).setParameter("q", q)
                .setParameter("filter", filter.name()).setParameter("now", now)
                .setParameter("pending", PENDING).setParameter("accepted", ACCEPTED)
                .setParameter("declined", DECLINED).setParameter("cancelled", CANCELLED).setParameter("expired", EXPIRED)
                .setFirstResult(offset).setMaxResults(21).getResultList().stream()
                .map(transfer -> entry(transfer, view, now)).toList();
    }

    @Transactional(readOnly = true)
    public NamespaceTransferEntry get(long id, String actor, View view) {
        return entry(require(id, actor, view), view, clock.instant());
    }

    @Transactional
    public NamespaceTransferEntry decide(long id, String actor, Decision action) {
        var mode = modes.forMutation();
        View view = action == Decision.CANCEL ? View.OUTGOING : View.INCOMING;
        NamespaceOwnershipTransfer transfer = require(id, actor, view);
        lockUsers(transfer.ownerId, transfer.recipientId);
        Namespace space = namespaces.findLockedById(transfer.namespaceId).orElse(null);
        em.refresh(transfer, LockModeType.PESSIMISTIC_WRITE);

        Instant now = clock.instant();
        if (transfer.status == ACCEPTED && action == Decision.ACCEPT) {
            return entry(transfer, view, now);
        }
        if (transfer.effectiveStatus(now) != PENDING) {
            throw conflict("error.namespaceTransfer.closed");
        }

        var status = switch (action) {
            case CANCEL -> CANCELLED;
            case DECLINE -> DECLINED;
            case ACCEPT -> {
                if (space == null || !access.canTransferOwnership(space)
                        || mode != null && mode.singleSpace()
                        || !isOwner(transfer.namespaceId, transfer.ownerId)
                        || !isRecipient(transfer.namespaceId, transfer.recipientId)) {
                    yield CANCELLED;
                }
                membership.transferOwnership(transfer.namespaceId, transfer.ownerId, actor);
                yield ACCEPTED;
            }
        };
        transfer.close(status, now);
        record(transfer, actor);
        return entry(transfer, view, now);
    }

    private NamespaceOwnershipTransfer require(long id, String actor, View view) {
        var transfer = em.find(NamespaceOwnershipTransfer.class, id);
        if (transfer == null || !actor.equals(view == View.OUTGOING ? transfer.ownerId : transfer.recipientId)) {
            throw unavailable();
        }
        return transfer;
    }

    private void lockUsers(String owner, String recipient) {
        Stream.of(owner, recipient).sorted().forEach(users::findLockedFreshById);
    }

    private boolean isOwner(long spaceId, String userId) {
        return membership.getMemberRole(spaceId, userId).orElse(null) == NamespaceRole.OWNER
                && users.findById(userId).map(UserAccount::isActive).orElse(false);
    }

    private boolean isRecipient(long spaceId, String userId) {
        return membership.getMemberRole(spaceId, userId).filter(role -> role != NamespaceRole.OWNER).isPresent()
                && users.findById(userId).map(UserAccount::isActive).orElse(false);
    }

    private NamespaceTransferEntry entry(NamespaceOwnershipTransfer transfer, View view, Instant now) {
        var status = transfer.effectiveStatus(now);
        List<Decision> actions = status == PENDING
                ? view == View.OUTGOING ? List.of(Decision.CANCEL) : List.of(Decision.ACCEPT, Decision.DECLINE)
                : List.of();
        return new NamespaceTransferEntry(transfer.id, transfer.namespaceSlug, transfer.namespaceName,
                name(transfer.ownerId), name(transfer.recipientId), status, actions, transfer.expiresAt);
    }

    private String name(String userId) {
        return users.findById(userId).map(UserAccount::getDisplayName).orElse(userId);
    }

    private void record(NamespaceOwnershipTransfer transfer, String actor) {
        audit.record(actor, "NAMESPACE_OWNERSHIP_TRANSFER", "NAMESPACE", transfer.namespaceId, null, null, null,
                AuditDetail.builder().put("request", transfer.id).put("from", transfer.ownerId)
                        .put("to", transfer.recipientId).put("status", transfer.status.name()).build());
        boolean outgoing = !actor.equals(transfer.ownerId);
        events.publishEvent(new NamespaceTransferNotice(transfer.id,
                outgoing ? transfer.ownerId : transfer.recipientId, transfer.status.name(), outgoing));
    }

    private DomainNotFoundException unavailable() {
        return new DomainNotFoundException("error.namespaceTransfer.unavailable");
    }

    private DomainConflictException conflict(String key) {
        return new DomainConflictException(key);
    }
}

package com.iflytek.skillhub.domain.registry;

import com.iflytek.skillhub.domain.audit.AuditDetail;
import com.iflytek.skillhub.domain.audit.AuditLogService;
import com.iflytek.skillhub.domain.namespace.Namespace;
import com.iflytek.skillhub.domain.namespace.NamespaceMemberRepository;
import com.iflytek.skillhub.domain.namespace.NamespaceMemberService;
import com.iflytek.skillhub.domain.namespace.NamespaceRepository;
import com.iflytek.skillhub.domain.namespace.NamespaceRole;
import com.iflytek.skillhub.domain.namespace.NamespaceService;
import com.iflytek.skillhub.domain.namespace.NamespaceStatus;
import com.iflytek.skillhub.domain.namespace.NamespaceType;
import com.iflytek.skillhub.domain.shared.exception.DomainBadRequestException;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.domain.shared.exception.DomainNotFoundException;
import com.iflytek.skillhub.domain.user.UserAccount;
import com.iflytek.skillhub.domain.user.UserAccountRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RegistryJoinService {
    @PersistenceContext
    private EntityManager em;

    private final RegistryModePolicy policies;
    private final NamespaceRepository namespaces;
    private final NamespaceMemberRepository memberships;
    private final NamespaceService namespaceService;
    private final NamespaceMemberService members;
    private final UserAccountRepository users;
    private final AuditLogService audit;

    public RegistryJoinService(RegistryModePolicy policies, NamespaceRepository namespaces,
                               NamespaceMemberRepository memberships, NamespaceService namespaceService,
                               NamespaceMemberService members, UserAccountRepository users, AuditLogService audit) {
        this.policies = policies;
        this.namespaces = namespaces;
        this.memberships = memberships;
        this.namespaceService = namespaceService;
        this.members = members;
        this.users = users;
        this.audit = audit;
    }

    public record Entry(long id, String applicant, String displayName, String status, String reviewerName) {}

    @Transactional
    public String submit(String slug, String actor) {
        if (policies.forMutation() != RegistryMode.ADVANCED) {
            throw new DomainForbiddenException("error.registry.mode.joinUnavailable");
        }
        users.findLockedById(actor).filter(UserAccount::isActive)
                .orElseThrow(() -> new DomainForbiddenException("error.auth.required"));
        Namespace space = space(slug);
        requireActive(namespaces.findLockedById(space.getId()).orElseThrow());
        if (memberships.findByNamespaceIdAndUserId(space.getId(), actor).isPresent()) {
            return "APPROVED";
        }
        int inserted = em.createNativeQuery("""
                INSERT INTO registry_namespace_join_request (namespace_id, applicant_id)
                VALUES (:namespace, :actor) ON CONFLICT DO NOTHING
                """).setParameter("namespace", space.getId()).setParameter("actor", actor).executeUpdate();
        if (inserted == 1) {
            audit.record(actor, "REGISTRY_NAMESPACE_JOIN_SUBMITTED", "NAMESPACE", space.getId(),
                    null, null, null, AuditDetail.of("applicant", actor));
        }
        return "PENDING";
    }

    @Transactional(readOnly = true)
    public List<Entry> pending(String slug, String actor) {
        Namespace space = space(slug);
        namespaceService.assertAdminOrOwner(space.getId(), actor);
        return rows("""
                SELECT j.id, j.applicant_id, u.display_name, j.status, CAST(NULL AS varchar)
                FROM registry_namespace_join_request j
                JOIN user_account u ON u.id=j.applicant_id WHERE j.namespace_id=:namespace AND j.status='PENDING'
                ORDER BY j.submitted_at, j.id
                """, space.getId());
    }

    @Transactional(readOnly = true)
    public List<Entry> mine(String actor) {
        return entries(em.createNativeQuery("""
                SELECT j.id, j.applicant_id, n.display_name,
                    CASE WHEN j.status='CANCELLED' AND j.decided_by=j.applicant_id THEN 'WITHDRAWN' ELSE j.status END,
                    reviewer.display_name
                FROM registry_namespace_join_request j
                JOIN namespace n ON n.id=j.namespace_id
                LEFT JOIN user_account reviewer ON reviewer.id=j.decided_by AND j.status IN ('APPROVED', 'REJECTED')
                WHERE j.applicant_id=:actor
                ORDER BY j.submitted_at DESC, j.id DESC
                """).setParameter("actor", actor).getResultList());
    }

    @Transactional
    public void withdraw(long id, String actor) {
        if (policies.forMutation() != RegistryMode.ADVANCED) {
            throw new DomainForbiddenException("error.registry.mode.joinUnavailable");
        }
        int updated = em.createNativeQuery("""
                UPDATE registry_namespace_join_request
                SET status='CANCELLED', decided_by=:actor, decided_at=CURRENT_TIMESTAMP
                WHERE id=:id AND applicant_id=:actor AND status='PENDING'
                """).setParameter("id", id).setParameter("actor", actor).executeUpdate();
        if (updated == 0) {
            throw new DomainNotFoundException("error.registry.mode.joinUnavailable");
        }
        audit.record(actor, "REGISTRY_NAMESPACE_JOIN_WITHDRAWN", "NAMESPACE_JOIN_REQUEST", id,
                null, null, null, AuditDetail.of("status", "WITHDRAWN"));
    }

    @Transactional
    public void decide(String slug, long id, boolean approve, String actor) {
        if (policies.forMutation() != RegistryMode.ADVANCED) {
            throw new DomainForbiddenException("error.registry.mode.joinUnavailable");
        }
        Namespace space = space(slug);
        namespaceService.assertAdminOrOwner(space.getId(), actor);
        List<?> applicants = em.createNativeQuery("""
                SELECT applicant_id FROM registry_namespace_join_request WHERE namespace_id=:space AND id=:id
                """).setParameter("space", space.getId()).setParameter("id", id).getResultList();
        if (applicants.isEmpty()) {
            throw new DomainNotFoundException("error.registry.mode.joinUnavailable");
        }
        String applicant = (String) applicants.getFirst();
        if (approve) {
            users.findLockedById(applicant).filter(UserAccount::isActive)
                    .orElseThrow(() -> new DomainBadRequestException("error.registry.mode.applicantUnavailable"));
        }
        requireActive(namespaces.findLockedById(space.getId()).orElseThrow());
        namespaceService.assertAdminOrOwner(space.getId(), actor);
        String status = approve ? "APPROVED" : "REJECTED";
        int updated = em.createNativeQuery("""
                UPDATE registry_namespace_join_request SET status=:status, decided_by=:actor, decided_at=CURRENT_TIMESTAMP
                WHERE id=:id AND status='PENDING'
                """).setParameter("status", status).setParameter("actor", actor).setParameter("id", id).executeUpdate();
        if (updated == 0) { return; }
        if (approve && memberships.findByNamespaceIdAndUserId(space.getId(), applicant).isEmpty()) {
            members.addMember(space.getId(), applicant, NamespaceRole.MEMBER, actor);
        }
        audit.record(actor, "REGISTRY_NAMESPACE_JOIN_DECIDED", "NAMESPACE", space.getId(), null, null, null,
                AuditDetail.builder().put("request", id).put("applicant", applicant).put("status", status).build());
    }

    private Namespace space(String slug) {
        return namespaces.findBySlug(slug).orElseThrow(() -> new DomainNotFoundException("namespace.not_found", slug));
    }

    private void requireActive(Namespace space) {
        if (space.getType() != NamespaceType.TEAM || space.getStatus() != NamespaceStatus.ACTIVE) {
            throw new DomainForbiddenException("error.registry.mode.joinUnavailable");
        }
    }

    private List<Entry> rows(String sql, long namespaceId) {
        return entries(em.createNativeQuery(sql).setParameter("namespace", namespaceId).getResultList());
    }

    private List<Entry> entries(List<?> rows) {
        return rows.stream().map(row -> (Object[]) row)
                .map(row -> new Entry(((Number) row[0]).longValue(),
                        (String) row[1], (String) row[2], (String) row[3], (String) row[4]))
                .toList();
    }
}

package com.iflytek.skillhub.domain.user;

import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import jakarta.persistence.EntityManager;

/** Both transfer services lock the participants first. Recheck the persisted role even at acceptance. */
public final class OffboardingPolicy {
    private OffboardingPolicy() {}

    public static void require(EntityManager em, String actor, String owner, String recipient) {
        requireAdministrator(em, actor, recipient);
        if (em.createNativeQuery("""
                SELECT id FROM user_account WHERE id=:owner AND status='DISABLED' AND NOT system_account
                """).setParameter("owner", owner).getResultList().isEmpty()) {
            throw new DomainConflictException("error.offboarding.disabled");
        }
    }

    public static void requireAdministrator(EntityManager em, String actor, String recipient) {
        if (actor.equals(recipient) || em.createNativeQuery("""
                SELECT b.id FROM user_role_binding b JOIN role r ON r.id=b.role_id
                JOIN user_account u ON u.id=b.user_id
                WHERE u.id=:actor AND u.status='ACTIVE' AND r.code='SUPER_ADMIN'
                FOR SHARE OF b
                """).setParameter("actor", actor).getResultList().isEmpty()) {
            throw new DomainForbiddenException("error.offboarding.actor");
        }
    }
}

package com.iflytek.skillhub.domain.skill;

import com.iflytek.skillhub.domain.namespace.Namespace;
import jakarta.persistence.*;
import java.time.Duration;
import java.time.Instant;

@Entity
@Table(name = "skill_ownership_transfer")
public class SkillOwnershipTransfer {
    public enum Status {
        AWAITING_OWNER, AWAITING_RECIPIENT, ACCEPTED, DECLINED, CANCELLED, EXPIRED;

        public boolean pending() {
            return this == AWAITING_OWNER || this == AWAITING_RECIPIENT;
        }
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;
    Long skillId;
    Long namespaceId;
    String namespaceSlug;
    String skillSlug;
    String skillName;
    @Enumerated(EnumType.STRING)
    SkillVisibility visibility;
    String requesterId;
    String originalOwnerId;
    String recipientId;
    boolean recovery;
    boolean offboarding;
    boolean recipientVisible;
    String reason;
    @Enumerated(EnumType.STRING)
    Status status;
    Instant createdAt;
    Instant expiresAt;
    Instant decidedAt;

    protected SkillOwnershipTransfer() {}

    SkillOwnershipTransfer(Skill skill, Namespace namespace, String requester, String recipient,
                           boolean recovery, String reason, Instant now) {
        skillId = skill.getId();
        namespaceId = namespace.getId();
        namespaceSlug = namespace.getSlug();
        skillSlug = skill.getSlug();
        skillName = skill.getDisplayName() == null ? skill.getSlug() : skill.getDisplayName();
        visibility = skill.getVisibility();
        requesterId = requester;
        originalOwnerId = skill.getOwnerId();
        recipientId = recipient;
        this.recovery = recovery;
        this.reason = reason;
        status = delegated() && !recovery ? Status.AWAITING_OWNER : Status.AWAITING_RECIPIENT;
        recipientVisible = status == Status.AWAITING_RECIPIENT;
        createdAt = now;
        expiresAt = now.plus(Duration.ofDays(7));
    }

    boolean delegated() {
        return !requesterId.equals(originalOwnerId);
    }

    Status effectiveStatus(Instant now) {
        return status.pending() && !expiresAt.isAfter(now) ? Status.EXPIRED : status;
    }

    boolean involves(String actor) {
        return requesterId.equals(actor) || originalOwnerId.equals(actor)
                || (recipientVisible && recipientId.equals(actor));
    }

    void changeStatus(Status next, Instant now) {
        status = next;
        if (next == Status.AWAITING_RECIPIENT) {
            recipientVisible = true;
        }
        decidedAt = next.pending() ? null : now;
    }
}

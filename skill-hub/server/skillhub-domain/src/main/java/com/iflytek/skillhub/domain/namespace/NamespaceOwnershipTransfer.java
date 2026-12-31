package com.iflytek.skillhub.domain.namespace;

import jakarta.persistence.*;
import java.time.Duration;
import java.time.Instant;

@Entity
@Table(name = "namespace_ownership_transfer")
public class NamespaceOwnershipTransfer {
    public enum Status { PENDING, ACCEPTED, DECLINED, CANCELLED, EXPIRED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;
    @Column(nullable = false)
    Long namespaceId;
    @Column(nullable = false)
    String namespaceSlug;
    @Column(nullable = false)
    String namespaceName;
    @Column(nullable = false)
    String ownerId;
    String requesterId;
    String reason;

    String requester() {
        return requesterId == null ? ownerId : requesterId;
    }

    @Column(nullable = false)
    String recipientId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    Status status;
    @Column(nullable = false)
    Instant createdAt;
    @Column(nullable = false)
    Instant expiresAt;
    Instant decidedAt;

    protected NamespaceOwnershipTransfer() {}

    NamespaceOwnershipTransfer(Namespace space, String ownerId, String recipientId, Instant createdAt) {
        namespaceId = space.getId();
        namespaceSlug = space.getSlug();
        namespaceName = space.getDisplayName();
        this.ownerId = ownerId;
        this.recipientId = recipientId;
        this.createdAt = createdAt;
        expiresAt = createdAt.plus(Duration.ofDays(7));
        status = Status.PENDING;
    }

    Status effectiveStatus(Instant now) {
        return status == Status.PENDING && !expiresAt.isAfter(now) ? Status.EXPIRED : status;
    }

    void close(Status next, Instant now) {
        status = next;
        decidedAt = now;
    }
}

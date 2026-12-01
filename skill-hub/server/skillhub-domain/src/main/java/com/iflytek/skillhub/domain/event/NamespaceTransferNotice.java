package com.iflytek.skillhub.domain.event;

public record NamespaceTransferNotice(long transferId, String userId, String status, boolean outgoing) {}

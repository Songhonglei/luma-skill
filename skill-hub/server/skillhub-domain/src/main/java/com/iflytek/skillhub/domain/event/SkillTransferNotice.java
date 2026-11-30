package com.iflytek.skillhub.domain.event;

public record SkillTransferNotice(long transferId, String recipientId, String status, boolean outgoing) {}

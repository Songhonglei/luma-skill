package com.iflytek.skillhub.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

public record MemberInvitationBatch(@NotEmpty @Size(max = 100) List<@NotNull @Size(max = 1024) String> emails) {

    public enum InvitationOutcome { READY, EXISTING, PENDING, DISABLED, INVITED, DUPLICATE, INVALID, CREATED, FAILED }

    public record MemberInvitationResult(String email, InvitationOutcome outcome, String token, Instant expiresAt) {
        public MemberInvitationResult(String email, InvitationOutcome outcome) {
            this(email, outcome, null, null);
        }
    }
}

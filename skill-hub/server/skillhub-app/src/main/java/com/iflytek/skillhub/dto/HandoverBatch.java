package com.iflytek.skillhub.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;

public record HandoverBatch(@NotBlank @Size(max = 128) String recipientId,
                            @NotBlank @Size(max = 500) String reason,
                            @NotEmpty @Size(max = 50) List<@Valid @NotNull HandoverItem> items) {
    public enum Kind { SKILL, SPACE }
    public record HandoverItem(@NotNull Kind kind, @Positive long id) {}
    public record HandoverResource(Kind kind, long id, String name, String coordinate, boolean pending) {}
    public record HandoverResult(Kind kind, long id, Long requestId, String error) {}
}

package com.iflytek.skillhub.compat.dto;

import java.util.List;

public record ClawHubRegistryModeration(
        boolean isSuspicious,
        boolean isMalwareBlocked,
        String verdict,
        List<String> reasonCodes,
        Long updatedAt,
        String engineVersion,
        String summary
) {
    public static ClawHubRegistryModeration from(ClawHubSkillResponse.ModerationInfo status) {
        return new ClawHubRegistryModeration(status.isSuspicious(), status.isMalwareBlocked(), status.verdict(),
                List.of(status.reasonCodes()), status.updatedAt(), status.engineVersion(), status.summary());
    }
}

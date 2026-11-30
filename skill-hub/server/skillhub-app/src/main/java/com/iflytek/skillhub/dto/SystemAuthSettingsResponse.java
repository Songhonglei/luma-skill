package com.iflytek.skillhub.dto;

import java.time.Instant;

public record SystemAuthSettingsResponse(
        boolean passwordLoginEnabled,
        boolean selfRegistrationEnabled,
        boolean adminActivationRequired,
        long version,
        Instant updatedAt
) {}

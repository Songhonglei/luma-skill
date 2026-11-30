package com.iflytek.skillhub.auth.settings;

import java.time.Instant;

public record LocalAuthSettings(
        long id,
        boolean passwordLoginEnabled,
        boolean selfRegistrationEnabled,
        boolean adminActivationRequired,
        long version,
        Instant updatedAt
) {
    public boolean registrationAvailable() {
        return passwordLoginEnabled && selfRegistrationEnabled;
    }
}

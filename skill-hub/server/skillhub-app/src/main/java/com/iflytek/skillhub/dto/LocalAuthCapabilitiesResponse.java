package com.iflytek.skillhub.dto;

public record LocalAuthCapabilitiesResponse(
        boolean passwordLoginEnabled,
        boolean selfRegistrationEnabled,
        boolean adminActivationRequired,
        boolean registrationAvailable
) {}

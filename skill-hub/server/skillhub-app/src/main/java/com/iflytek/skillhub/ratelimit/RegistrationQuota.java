package com.iflytek.skillhub.ratelimit;

import com.iflytek.skillhub.auth.exception.AuthFlowException;
import com.iflytek.skillhub.auth.local.LocalAccountInvitationService;
import com.iflytek.skillhub.config.RateLimitProperties;
import com.iflytek.skillhub.dto.LocalRegisterRequest;
import com.iflytek.skillhub.metrics.SkillHubMetrics;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public record RegistrationQuota(LocalAccountInvitationService invitations, RateLimiter limiter,
                                RateLimitProperties properties, ClientIpResolver ips, SkillHubMetrics metrics) {
    public void check(LocalRegisterRequest input, HttpServletRequest request, HttpServletResponse response) {
        if (!properties.isEnabled()) return;
        var invitation = invitations.activeQuotaKey(input.invitationToken(), input.email());
        String category = invitation.isPresent() ? "auth-register-invite" : "auth-register";
        int window = properties.windowSecondsFor(category, 300);
        String user = (String) request.getAttribute("userId");
        int limit = user == null || invitation.isPresent()
                ? properties.anonymousFor(category, 5) : properties.authenticatedFor(category, 10);
        String subject = invitation.map(key -> "invite:" + key)
                .orElseGet(() -> user == null ? "ip:" + ips.resolve(request) : "user:" + user);
        if (!limiter.tryAcquire("ratelimit:" + category + ":" + subject, limit, window)) {
            metrics.incrementRateLimitExceeded(category);
            response.setHeader("Retry-After", Integer.toString(window));
            throw new AuthFlowException(HttpStatus.TOO_MANY_REQUESTS, "error.auth.registration.limit", window);
        }
    }
}

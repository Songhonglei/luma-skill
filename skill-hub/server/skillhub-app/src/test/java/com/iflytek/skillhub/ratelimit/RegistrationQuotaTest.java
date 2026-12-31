package com.iflytek.skillhub.ratelimit;

import com.iflytek.skillhub.auth.exception.AuthFlowException;
import com.iflytek.skillhub.auth.local.LocalAccountInvitationService;
import com.iflytek.skillhub.config.RateLimitProperties;
import com.iflytek.skillhub.dto.LocalRegisterRequest;
import com.iflytek.skillhub.metrics.SkillHubMetrics;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class RegistrationQuotaTest {
    @Test
    void invalidInvitesShareAnonymousQuotaAndValidInvitesAreIndependentAndBounded() {
        var invitations = mock(LocalAccountInvitationService.class);
        var quota = new RegistrationQuota(invitations, new InMemorySlidingWindowRateLimiter(),
                new RateLimitProperties(), new ClientIpResolver(), mock(SkillHubMetrics.class));
        var request = new MockHttpServletRequest();
        var response = new MockHttpServletResponse();
        String email = "test@example.test";
        for (int i = 0; i < 5; i++) quota.check(new LocalRegisterRequest("user", "", email, null), request, response);
        assertThatThrownBy(() -> quota.check(new LocalRegisterRequest("user", "", email, "wrong"), request, response))
                .isInstanceOf(AuthFlowException.class);
        assertThat(response.getHeader("Retry-After")).isEqualTo("300");
        for (int i = 0; i < 10; i++) {
            String token = "link-" + i;
            when(invitations.activeQuotaKey(token, email)).thenReturn(Optional.of("key-" + i));
            var input = new LocalRegisterRequest("user", "", email, token);
            for (int attempt = 0; attempt < 5; attempt++) quota.check(input, request, response);
            assertThatThrownBy(() -> quota.check(input, request, response)).isInstanceOf(AuthFlowException.class);
        }
    }
}

package com.iflytek.skillhub.auth.local;

import com.iflytek.skillhub.auth.exception.AuthFlowException;
import com.iflytek.skillhub.auth.settings.LocalAuthSettingsService;
import com.iflytek.skillhub.domain.user.UserAccountRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class LocalAccountInvitationService {
    private static final Duration VALIDITY = Duration.ofHours(24);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final JdbcTemplate jdbc;
    private final LocalAuthSettingsService settings;
    private final UserAccountRepository users;
    private final Clock clock;

    public LocalAccountInvitationService(JdbcTemplate jdbc, LocalAuthSettingsService settings,
                                         UserAccountRepository users, Clock clock) {
        this.jdbc = jdbc;
        this.settings = settings;
        this.users = users;
        this.clock = clock;
    }

    public record Invitation(String token, Instant expiresAt) {}

    @Transactional
    public Invitation create(String email, String actor) {
        settings.requirePasswordLogin();
        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
        if (users.findByEmailIgnoreCase(normalizedEmail).isPresent()) {
            throw new AuthFlowException(HttpStatus.CONFLICT, "error.auth.local.email.exists");
        }
        return issue(normalizedEmail, actor, true).orElseThrow();
    }

    /** A batch retry must never rotate a link another administrator may have already shared. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Optional<Invitation> createIfAbsent(String email, String actor) {
        settings.requirePasswordLogin();
        String normalized = email.trim().toLowerCase(Locale.ROOT);
        if (!LocalAuthService.isValidEmail(normalized) || normalized.length() > 254) {
            throw new AuthFlowException(HttpStatus.BAD_REQUEST, "validation.auth.local.email.invalid");
        }
        if (users.findByEmailIgnoreCase(normalized).isPresent()) {
            throw new AuthFlowException(HttpStatus.CONFLICT, "error.auth.local.email.exists");
        }
        return issue(normalized, actor, false);
    }

    private Optional<Invitation> issue(String normalizedEmail, String actor, boolean replace) {
        byte[] secret = new byte[32];
        RANDOM.nextBytes(secret);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
        Instant now = clock.instant();
        Instant expiresAt = now.plus(VALIDITY);
        int changes = jdbc.update("""
                INSERT INTO local_account_invitation (email, token_hash, invited_by, expires_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT (email) DO UPDATE SET token_hash = EXCLUDED.token_hash,
                    invited_by = EXCLUDED.invited_by, expires_at = EXCLUDED.expires_at, consumed_at = NULL
                WHERE ? OR local_account_invitation.expires_at <= ?
                """, normalizedEmail, hash(token), actor, Timestamp.from(expiresAt), replace, Timestamp.from(now));
        return changes == 1 ? Optional.of(new Invitation(token, expiresAt)) : Optional.empty();
    }

    /** Read-only routing hint. Consumption still rechecks the original link under the registration transaction. */
    public Optional<String> activeQuotaKey(String token, String email) {
        if (token == null || token.isBlank() || email == null) return Optional.empty();
        String digest = hash(token);
        boolean valid = Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM local_account_invitation
                    WHERE email = ? AND token_hash = ? AND consumed_at IS NULL AND expires_at > ?)
                """, Boolean.class, email.strip().toLowerCase(Locale.ROOT), digest, Timestamp.from(clock.instant())));
        return valid ? Optional.of(hash("quota:" + digest)) : Optional.empty();
    }

    /** A link is consumed only when its registration transaction succeeds. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void consume(String token, String email) {
        Instant now = clock.instant();
        int updated = jdbc.update("""
                UPDATE local_account_invitation SET consumed_at = ?
                WHERE email = ? AND token_hash = ? AND consumed_at IS NULL AND expires_at > ?
                """, Timestamp.from(now), email, hash(token), Timestamp.from(now));
        if (updated != 1) {
            throw new AuthFlowException(HttpStatus.BAD_REQUEST, "error.auth.local.invitation.invalid");
        }
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is required", exception);
        }
    }
}

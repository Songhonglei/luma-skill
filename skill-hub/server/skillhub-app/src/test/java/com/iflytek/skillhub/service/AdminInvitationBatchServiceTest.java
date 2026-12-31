package com.iflytek.skillhub.service;

import com.iflytek.skillhub.auth.local.LocalAccountInvitationService;
import com.iflytek.skillhub.auth.settings.LocalAuthSettingsService;
import com.iflytek.skillhub.domain.user.UserAccountRepository;
import com.iflytek.skillhub.dto.MemberInvitationBatch;
import com.iflytek.skillhub.dto.MemberInvitationBatch.MemberInvitationResult;
import com.iflytek.skillhub.dto.OffboardingSummary;
import com.iflytek.skillhub.repository.AdminMemberQueryRepository;
import com.iflytek.skillhub.support.PostgresTestImage;
import jakarta.validation.Validation;
import java.time.Clock;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static com.iflytek.skillhub.dto.MemberInvitationBatch.InvitationOutcome.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

@Testcontainers
class AdminInvitationBatchServiceTest {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresTestImage.name());
    private static final Clock CLOCK = Clock.fixed(java.time.Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS),
            java.time.ZoneOffset.UTC);
    private static JdbcTemplate jdbc;
    private static AdminMemberQueryRepository queries;
    private static AdminInvitationBatchService batches;

    @BeforeAll
    static void setup() {
        var source = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        Flyway.configure().dataSource(source).locations("classpath:db/migration").load().migrate();
        jdbc = new JdbcTemplate(source);
        queries = new AdminMemberQueryRepository(new NamedParameterJdbcTemplate(jdbc), CLOCK);
        var settings = mock(LocalAuthSettingsService.class);
        var invitations = new LocalAccountInvitationService(jdbc, settings, mock(UserAccountRepository.class), CLOCK);
        batches = new AdminInvitationBatchService(queries, invitations, settings,
                Validation.buildDefaultValidatorFactory().getValidator());
        jdbc.update("""
                INSERT INTO user_account (id, display_name, email, status) VALUES
                ('ops-owner', 'Owner', 'owner@example.test', 'ACTIVE'),
                ('ops-pending', 'Pending', 'pending@example.test', 'PENDING'),
                ('ops-disabled', 'Disabled', 'disabled@example.test', 'DISABLED')
                """);
    }

    @Test
    void previewDoesNotWriteAndSubmitRechecksChanges() {
        var input = new MemberInvitationBatch(List.of(" New@EXAMPLE.test ", "new@example.test", "broken", "a@local",
                "PENDING@example.test", "disabled@example.test", "owner@example.test"));
        var preview = batches.preview(input);
        assertThat(preview).extracting(MemberInvitationResult::outcome)
                .containsExactly(READY, DUPLICATE, INVALID, INVALID, PENDING, DISABLED, EXISTING);
        assertThat(preview).allMatch(row -> row.token() == null);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM local_account_invitation WHERE email = 'new@example.test'",
                Integer.class)).isZero();
        jdbc.update("INSERT INTO user_account(id, display_name, email) VALUES ('ops-new', 'New', 'new@example.test')");
        assertThat(batches.create(input, "ops-owner")).allMatch(row -> row.token() == null);
    }

    @Test
    void concurrentBatchesAndRetriesPreserveTheFirstLinkUntilItExpires() throws Exception {
        var input = new MemberInvitationBatch(List.of("concurrent@example.test"));
        var start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var tasks = List.of("first", "second").stream().map(actor -> executor.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return batches.create(input, actor).getFirst();
            })).toList();
            start.countDown();
            var rows = List.of(tasks.getFirst().get(10, TimeUnit.SECONDS), tasks.getLast().get(10, TimeUnit.SECONDS));
            assertThat(rows).extracting(MemberInvitationResult::outcome).containsExactlyInAnyOrder(CREATED, INVITED);
            assertThat(rows).filteredOn(row -> row.token() != null).hasSize(1);
        }
        String sql = "SELECT token_hash FROM local_account_invitation WHERE email = 'concurrent@example.test'";
        String original = jdbc.queryForObject(sql, String.class);
        assertThat(batches.create(input, "retry").getFirst().outcome()).isEqualTo(INVITED);
        assertThat(jdbc.queryForObject(sql, String.class)).isEqualTo(original);
        jdbc.update("UPDATE local_account_invitation SET expires_at = now() - interval '1 hour' WHERE email = 'concurrent@example.test'");
        assertThat(batches.create(input, "retry").getFirst().outcome()).isEqualTo(CREATED);
        assertThat(jdbc.queryForObject(sql, String.class)).isNotEqualTo(original);
    }

    @Test
    void failureOnOneAddressDoesNotReplaceOtherSuccesses() {
        var input = new MemberInvitationBatch(List.of("ok@example.test", "blocked@example.test"));
        jdbc.execute("ALTER TABLE local_account_invitation ADD CONSTRAINT blocked_test CHECK(email <> 'blocked@example.test')");
        try {
            assertThat(batches.create(input, "ops-owner")).extracting(MemberInvitationResult::outcome)
                    .containsExactly(CREATED, FAILED);
        } finally {
            jdbc.execute("ALTER TABLE local_account_invitation DROP CONSTRAINT blocked_test");
        }
        assertThat(batches.create(input, "ops-owner")).extracting(MemberInvitationResult::outcome)
                .containsExactly(INVITED, CREATED);
    }

    @Test
    void offboardingCountsPrivateSkillsWithoutListingThemAndExcludesExpiredTransfers() {
        long space = jdbc.queryForObject("""
                INSERT INTO namespace (slug, display_name, type) VALUES ('ops-team', 'Ops', 'TEAM') RETURNING id
                """, Long.class);
        jdbc.update("INSERT INTO namespace_member(namespace_id, user_id, role) VALUES (?, 'ops-owner', 'OWNER')", space);
        jdbc.update("INSERT INTO skill(namespace_id, slug, owner_id, visibility) VALUES (?, 'hidden', 'ops-owner', 'PRIVATE')", space);
        jdbc.update("INSERT INTO registry_namespace_join_request(namespace_id, applicant_id) VALUES (?, 'ops-pending')", space);
        jdbc.update("""
                INSERT INTO namespace_ownership_transfer(namespace_id, namespace_slug, namespace_name, owner_id,
                    recipient_id, status, created_at, expires_at)
                VALUES (?, 'ops-team', 'Ops', 'ops-owner', 'ops-pending', 'PENDING', now(), now()+interval '1 hour')
                """, space);
        assertThat(queries.offboarding("ops-owner")).isEqualTo(new OffboardingSummary(1, 1, 0, 1));
        jdbc.update("UPDATE namespace_ownership_transfer SET expires_at = ? WHERE namespace_id = ?",
                java.sql.Timestamp.from(CLOCK.instant()), space);
        assertThat(queries.offboarding("ops-pending")).isEqualTo(new OffboardingSummary(0, 0, 1, 0));
    }
}

package com.iflytek.skillhub.repository;

import com.iflytek.skillhub.dto.AdminAlertResponse.Category;
import com.iflytek.skillhub.support.PostgresTestImage;
import java.time.Duration;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.assertj.core.api.Assertions.assertThat;

@Testcontainers
class AdminAlertQueryRepositoryTest {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresTestImage.name());

    @Test
    void alertsFollowTheLatestActiveScanAttemptAndClearOnRetryOrCompletion() {
        var dataSource = new DriverManagerDataSource(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").load().migrate();
        var jdbc = new JdbcTemplate(dataSource);
        var alerts = new AdminAlertQueryRepository(jdbc, Duration.ofMinutes(10));
        long skill = jdbc.queryForObject("""
                INSERT INTO skill (namespace_id, slug, owner_id, visibility, status)
                SELECT id, 'timeout-check', 'github-sync-publisher', 'PUBLIC', 'ACTIVE'
                FROM namespace WHERE slug = 'global' RETURNING id
                """, Long.class);
        long version = jdbc.queryForObject("""
                INSERT INTO skill_version (skill_id, version, status, created_by)
                VALUES (?, '1.0', 'SCANNING', 'github-sync-publisher') RETURNING id
                """, Long.class, skill);
        jdbc.update("""
                INSERT INTO security_audit (skill_version_id, scanner_type, verdict, is_safe, created_at)
                VALUES (?, 'SKILL_SCANNER', 'SUSPICIOUS', false, now() - interval '11 minutes')
                """, version);

        assertThat(alerts.summary().scanTimeout()).isEqualTo(1);
        assertThat(alerts.summary().scanTimeoutSeconds()).isEqualTo(600);
        var detail = alerts.list(Category.SCAN_TIMEOUT, 0, 10);
        assertThat(detail.total()).isEqualTo(1);
        assertThat(detail.items()).singleElement().satisfies(row -> {
            assertThat(row.id()).isEqualTo(version);
            assertThat(row.occurredAt()).isNotNull();
        });
        assertThat(alerts.list(Category.SCAN_TIMEOUT, 1, 10).items()).isEmpty();
        jdbc.update("UPDATE skill_version SET status = 'PUBLISHED' WHERE id = ?", version);
        assertThat(alerts.summary().scanTimeout()).isEqualTo(1);
        long retry = jdbc.queryForObject("""
                INSERT INTO security_audit (skill_version_id, scanner_type, verdict, is_safe)
                VALUES (?, 'SKILL_SCANNER', 'SUSPICIOUS', false) RETURNING id
                """, Long.class, version);
        assertThat(alerts.summary().scanTimeout()).isZero();
        jdbc.update("UPDATE security_audit SET scanned_at = now() WHERE id = ?", retry);
        assertThat(alerts.list(Category.SCAN_TIMEOUT, 0, 10).total()).isZero();
        jdbc.update("UPDATE skill_version SET status = 'SCAN_FAILED' WHERE id = ?", version);
        assertThat(alerts.summary().scanFailed()).isEqualTo(1);
        jdbc.update("INSERT INTO user_account (id,display_name,status) VALUES ('departed','Old owner','DISABLED'),('receiver','New owner','ACTIVE')");
        jdbc.update("UPDATE skill SET owner_id='departed' WHERE id=?", skill);
        assertThat(alerts.summary().inactiveOwner()).isEqualTo(1);
        assertThat(alerts.list(Category.INACTIVE_OWNER, 0, 5).items().getFirst().ownerId()).isEqualTo("departed");
        jdbc.update("""
                INSERT INTO skill_ownership_transfer(skill_id,namespace_id,namespace_slug,skill_slug,skill_name,
                    visibility,requester_id,original_owner_id,recipient_id,recovery,offboarding,recipient_visible,
                    status,created_at,expires_at)
                SELECT id, namespace_id,'global',slug,slug,visibility,'admin','departed','receiver',true,true,true,
                    'AWAITING_RECIPIENT',now()-interval '8 days',now()-interval '1 day' FROM skill WHERE id=?
                """, skill);
        assertThat(alerts.summary().overdueHandover()).isEqualTo(1);
        assertThat(alerts.list(Category.OVERDUE_HANDOVER, 0, 5).total()).isEqualTo(1);
        jdbc.update("UPDATE skill SET owner_id='receiver' WHERE id=?", skill);
        assertThat(alerts.summary().inactiveOwner()).isZero();
        assertThat(alerts.summary().overdueHandover()).isZero();
        assertThat(alerts.summary().scanTimeout()).isZero();
    }
}

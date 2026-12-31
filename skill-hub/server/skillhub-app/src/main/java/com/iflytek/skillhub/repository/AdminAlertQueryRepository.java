package com.iflytek.skillhub.repository;

import com.iflytek.skillhub.dto.AdminAlertResponse;
import com.iflytek.skillhub.dto.AdminAlertResponse.Category;
import com.iflytek.skillhub.dto.AdminAlertResponse.ContactRole;
import com.iflytek.skillhub.dto.PageResponse;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class AdminAlertQueryRepository {
    private static final String PENDING = """
            WITH pending AS (
                SELECT r.id, r.namespace_id, r.submitted_by, r.submitted_at, r.registry_mode,
                    r.contribution_owner_id, n.type AS namespace_type,
                    (r.contribution_owner_id IS NOT NULL AND
                        (r.contribution_owner_approved_at IS NULL OR r.registry_mode IS NOT DISTINCT FROM 'AGILE')) AS needs_owner
                FROM review_task r JOIN namespace n ON n.id = r.namespace_id
                WHERE r.status = 'PENDING'
                    AND (r.registry_mode IS DISTINCT FROM 'AGILE' OR r.contribution_owner_id IS NOT NULL
                        OR r.subject_type = 'SKILL_METADATA' OR r.avatar_candidate_id IS NOT NULL OR r.avatar_removal)
            )
            """;

    // Use the same eligibility query for the count, drill-down and displayed contact.
    private static final String REVIEWERS = """
            SELECT u.display_name, 'SKILL_OWNER' AS contact_role, 0 AS priority
            FROM user_account u
            WHERE p.needs_owner AND u.id = p.contribution_owner_id AND u.status = 'ACTIVE'
                AND u.id <> p.submitted_by
            UNION ALL
            SELECT u.display_name, 'SPACE_REVIEWER', 1
            FROM namespace_member m JOIN user_account u ON u.id = m.user_id
            WHERE NOT p.needs_owner AND p.registry_mode IS DISTINCT FROM 'AGILE'
                AND p.namespace_type = 'TEAM' AND m.namespace_id = p.namespace_id
                AND m.role IN ('ADMIN', 'OWNER') AND u.status = 'ACTIVE'
                AND (u.id <> p.submitted_by OR p.registry_mode IS NULL)
            UNION ALL
            SELECT u.display_name, 'PLATFORM_REVIEWER', 2
            FROM user_role_binding b JOIN user_account u ON u.id = b.user_id JOIN role r ON r.id = b.role_id
            WHERE NOT p.needs_owner
                AND (p.namespace_type <> 'TEAM' OR p.registry_mode IS NULL OR p.registry_mode = 'AGILE')
                AND u.status = 'ACTIVE' AND r.code IN ('SKILL_ADMIN', 'SUPER_ADMIN')
                AND (u.id <> p.submitted_by OR (p.registry_mode IS NULL AND r.code = 'SUPER_ADMIN'))
            """;
    private static final String OVER_DAY = "p.submitted_at < CURRENT_TIMESTAMP - INTERVAL '24 hours'";
    private static final String WITHOUT_REVIEWER = "NOT EXISTS (" + REVIEWERS + ")";
    private static final String SCAN_FROM = """
            FROM skill_version v JOIN skill s ON s.id = v.skill_id
            JOIN namespace n ON n.id = s.namespace_id
            """;
    private static final String VISIBLE_SPACE = """
                AND (n.type = 'GLOBAL' OR NOT EXISTS (
                    SELECT 1 FROM registry_operating_mode WHERE mode IN ('AGILE', 'STANDARD')
                ))
            """;

    private static final String FAILED_SCAN_FILTER = " WHERE v.status = 'SCAN_FAILED' " + VISIBLE_SPACE;

    // Start the timer at the current attempt, including scans of auto-published versions.
    // A retry supersedes an older pending attempt without changing the version creation time.
    private static final String TIMED_OUT_SCANS = SCAN_FROM + """
            JOIN security_audit a ON a.skill_version_id = v.id
            WHERE v.status IN ('SCANNING', 'PUBLISHED') AND a.scanner_type = 'SKILL_SCANNER'
              AND a.deleted_at IS NULL AND a.scanned_at IS NULL
              AND a.created_at <= CURRENT_TIMESTAMP - (? * INTERVAL '1 millisecond')
              AND NOT EXISTS (
                  SELECT 1 FROM security_audit newer
                  WHERE newer.skill_version_id = v.id AND newer.scanner_type = a.scanner_type
                    AND newer.deleted_at IS NULL AND (newer.created_at, newer.id) > (a.created_at, a.id)
              )
            """ + VISIBLE_SPACE;

    // Only live ownerships count. A new assignment supersedes the previous expired request.
    private static final String OWNERS = """
            SELECT s.id, 'SKILL' AS subject_type, coalesce(s.display_name,s.slug) AS title,
                   n.slug AS namespace, s.slug, u.id AS owner_id, u.display_name, u.updated_at AS inactive_since
            FROM user_account u JOIN skill s ON s.owner_id=u.id JOIN namespace n ON n.id=s.namespace_id
            WHERE u.status='DISABLED' AND NOT u.system_account AND n.type IN ('GLOBAL','TEAM')
                AND n.status <> 'ARCHIVED' AND s.status <> 'ARCHIVED'
            """ + VISIBLE_SPACE + """
            UNION ALL
            SELECT n.id, 'SPACE', n.display_name, n.slug, NULL, u.id, u.display_name, u.updated_at
            FROM user_account u JOIN namespace_member m ON m.user_id=u.id AND m.role='OWNER'
            JOIN namespace n ON n.id=m.namespace_id
            WHERE u.status='DISABLED' AND NOT u.system_account AND n.type='TEAM' AND n.status <> 'ARCHIVED'
            """ + VISIBLE_SPACE;

    private static final String OVERDUE = """
            SELECT o.*, last_request.expires_at
            FROM affected o
            JOIN LATERAL (
                SELECT * FROM (
                    SELECT t.id, t.expires_at, t.status, t.offboarding AS handover
                    FROM skill_ownership_transfer t WHERE o.subject_type='SKILL' AND t.skill_id=o.id
                        AND t.original_owner_id=o.owner_id
                    UNION ALL
                    SELECT t.id, t.expires_at, t.status, t.reason IS NOT NULL
                    FROM namespace_ownership_transfer t WHERE o.subject_type='SPACE' AND t.namespace_id=o.id
                        AND t.owner_id=o.owner_id
                ) requests ORDER BY id DESC LIMIT 1
            ) last_request ON last_request.handover AND last_request.expires_at <= CURRENT_TIMESTAMP
                 AND last_request.status IN ('PENDING','AWAITING_RECIPIENT','EXPIRED')
            """;

    private final JdbcTemplate jdbc;
    private final long timeoutMillis;

    public AdminAlertQueryRepository(JdbcTemplate jdbc,
            @Value("${skillhub.security.stream.max-unavailable-age:PT1H}") Duration timeout) {
        this.jdbc = jdbc;
        this.timeoutMillis = timeout.toMillis();
    }

    public AdminAlertResponse.AdminAlertSummaryResponse summary() {
        return jdbc.queryForObject(PENDING + """
                , affected AS (%s)
                SELECT (SELECT COUNT(*) FROM affected) AS inactive,
                    (SELECT COUNT(*) FROM (%s) late) AS overdue,
                    COUNT(*) FILTER (WHERE %s) AS older,
                    COUNT(*) FILTER (WHERE %s) AS without_reviewer,
                    (SELECT COUNT(*) %s %s) AS failed,
                    (SELECT COUNT(*) %s) AS timed_out
                FROM pending p
                """.formatted(OWNERS, OVERDUE, OVER_DAY, WITHOUT_REVIEWER, SCAN_FROM, FAILED_SCAN_FILTER, TIMED_OUT_SCANS),
                (rs, row) -> new AdminAlertResponse.AdminAlertSummaryResponse(
                        rs.getLong("older"), rs.getLong("without_reviewer"), rs.getLong("failed"),
                        rs.getLong("timed_out"), Math.ceilDiv(timeoutMillis, 1000L),
                        rs.getLong("inactive"), rs.getLong("overdue")), timeoutMillis);
    }

    public PageResponse<AdminAlertResponse> list(Category category, int page, int size) {
        long offset = (long) page * size;
        if (category == Category.INACTIVE_OWNER || category == Category.OVERDUE_HANDOVER) {
            boolean late = category == Category.OVERDUE_HANDOVER;
            String from = "WITH affected AS (" + OWNERS + ") ";
            String rows = late ? " FROM (" + OVERDUE + ") overdue" : " FROM affected";
            long total = count(from + "SELECT COUNT(*)" + rows);
            String time = late ? "expires_at" : "inactive_since";
            List<AdminAlertResponse> details = offset >= total ? List.of() : jdbc.query(
                    from + "SELECT *" + rows + " ORDER BY " + time + ", subject_type, id LIMIT ? OFFSET ?",
                    (rs, i) -> new AdminAlertResponse(rs.getLong("id"), rs.getString("subject_type"),
                            rs.getString("title"), rs.getString("namespace"), rs.getString("slug"), null,
                            rs.getTimestamp(time).toInstant(), rs.getString("display_name"),
                            ContactRole.SUPER_ADMIN, null, rs.getString("owner_id")), size, offset);
            return new PageResponse<>(details, total, page, size);
        }
        if (category == Category.SCAN_TIMEOUT) {
            long total = jdbc.queryForObject("SELECT COUNT(*) " + TIMED_OUT_SCANS, Long.class, timeoutMillis);
            return new PageResponse<>(offset >= total ? List.of() : timedOutScans(size, offset), total, page, size);
        }
        if (category == Category.SCAN_FAILED) {
            long total = count("SELECT COUNT(*) " + SCAN_FROM + FAILED_SCAN_FILTER);
            return new PageResponse<>(offset >= total ? List.of() : failedScans(size, offset), total, page, size);
        }

        String predicate = category == Category.WAITING_OVER_DAY ? OVER_DAY : WITHOUT_REVIEWER;
        long total = count(PENDING + "SELECT COUNT(*) FROM pending p WHERE " + predicate);
        return new PageResponse<>(offset >= total ? List.of() : reviews(predicate, size, offset), total, page, size);
    }

    private long count(String sql) {
        return jdbc.queryForObject(sql, Long.class);
    }

    private List<AdminAlertResponse> reviews(String predicate, int size, long offset) {
        return jdbc.query(PENDING + """
                , selected AS (
                    SELECT p.* FROM pending p WHERE %s ORDER BY p.submitted_at, p.id LIMIT ? OFFSET ?
                )
                SELECT task.id, task.subject_type, %s AS title, ns.slug AS namespace,
                    COALESCE(skill.slug, suite.slug) AS slug, task.subject_version AS version,
                    p.submitted_at AS occurred_at, author.display_name AS submitter,
                    COALESCE(contact.contact_role, CASE
                        WHEN p.needs_owner THEN 'SKILL_OWNER'
                        WHEN p.namespace_type = 'TEAM' AND p.registry_mode IS DISTINCT FROM 'AGILE' THEN 'SPACE_OWNER'
                        ELSE 'PLATFORM_REVIEWER' END) AS contact_role,
                    COALESCE(contact.display_name, CASE
                        WHEN p.needs_owner THEN contribution_owner.display_name
                        WHEN p.namespace_type = 'TEAM' THEN space_owner.display_name END) AS contact_name
                %s
                JOIN selected p ON p.id = task.id
                LEFT JOIN user_account contribution_owner ON contribution_owner.id = p.contribution_owner_id
                LEFT JOIN LATERAL (
                    %s ORDER BY priority, display_name LIMIT 1
                ) contact ON TRUE
                LEFT JOIN LATERAL (
                    SELECT u.display_name FROM namespace_member m JOIN user_account u ON u.id = m.user_id
                    WHERE p.namespace_type = 'TEAM' AND p.registry_mode IS DISTINCT FROM 'AGILE'
                        AND m.namespace_id = p.namespace_id
                        AND m.role = 'OWNER' AND u.status = 'ACTIVE'
                    ORDER BY u.display_name, u.id LIMIT 1
                ) space_owner ON contact.contact_role IS NULL AND NOT p.needs_owner
                ORDER BY p.submitted_at, p.id
                """.formatted(predicate, JpaReviewQueueQueryRepository.NAME,
                        JpaReviewQueueQueryRepository.FROM, REVIEWERS), AdminAlertQueryRepository::toAlert, size, offset);
    }

    private List<AdminAlertResponse> timedOutScans(int size, long offset) {
        return jdbc.query("""
                SELECT v.id, 'SKILL_VERSION' AS subject_type, COALESCE(s.display_name, s.slug) AS title,
                    n.slug AS namespace, s.slug, v.version, a.created_at AS occurred_at,
                    (SELECT display_name FROM user_account WHERE id = v.created_by) AS submitter,
                    'SCAN_OPERATOR' AS contact_role, NULL AS contact_name
                """ + TIMED_OUT_SCANS + " ORDER BY a.created_at, v.id LIMIT ? OFFSET ?",
                AdminAlertQueryRepository::toAlert, timeoutMillis, size, offset);
    }

    private List<AdminAlertResponse> failedScans(int size, long offset) {
        return jdbc.query("""
                SELECT v.id, 'SKILL_VERSION' AS subject_type, COALESCE(s.display_name, s.slug) AS title,
                    n.slug AS namespace, s.slug, v.version,
                    audit.scanned_at AS occurred_at,
                    author.display_name AS submitter, 'SCAN_OPERATOR' AS contact_role,
                    NULL AS contact_name
                """ + SCAN_FROM + """
                LEFT JOIN user_account author ON author.id = v.created_by
                LEFT JOIN LATERAL (
                    SELECT a.scanned_at FROM security_audit a
                    WHERE a.skill_version_id = v.id AND a.deleted_at IS NULL AND a.failure_reason IS NOT NULL
                    ORDER BY a.created_at DESC, a.id DESC LIMIT 1
                ) audit ON TRUE
                """ + FAILED_SCAN_FILTER + """
                ORDER BY COALESCE(audit.scanned_at, v.created_at) DESC, v.id DESC LIMIT ? OFFSET ?
                """, AdminAlertQueryRepository::toAlert, size, offset);
    }

    private static AdminAlertResponse toAlert(ResultSet rs, int row) throws SQLException {
        OffsetDateTime occurredAt = rs.getObject("occurred_at", OffsetDateTime.class);
        return new AdminAlertResponse(rs.getLong("id"), rs.getString("subject_type"), rs.getString("title"),
                rs.getString("namespace"), rs.getString("slug"), rs.getString("version"),
                occurredAt == null ? null : occurredAt.toInstant(), rs.getString("submitter"),
                ContactRole.valueOf(rs.getString("contact_role")), rs.getString("contact_name"), null);
    }
}

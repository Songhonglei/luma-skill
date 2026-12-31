package com.iflytek.skillhub.repository;

import com.iflytek.skillhub.dto.MemberInvitationBatch.InvitationOutcome;
import com.iflytek.skillhub.dto.OffboardingSummary;
import com.iflytek.skillhub.dto.HandoverBatch.HandoverResource;
import com.iflytek.skillhub.dto.HandoverBatch.Kind;
import com.iflytek.skillhub.dto.PageResponse;
import com.iflytek.skillhub.domain.shared.exception.DomainNotFoundException;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/** Bulk projections avoid individual account/transfer queries and never select token hashes. */
@Repository
public class AdminMemberQueryRepository {
    private final NamedParameterJdbcTemplate jdbc;
    private final Clock clock;

    public AdminMemberQueryRepository(NamedParameterJdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public Map<String, InvitationOutcome> existingAddresses(Set<String> emails) {
        if (emails.isEmpty()) return Map.of();
        Map<String, InvitationOutcome> results = new HashMap<>();
        jdbc.query("""
                SELECT lower(email) AS address, status FROM user_account WHERE lower(email) IN (:emails)
                UNION ALL
                SELECT email, 'INVITED' FROM local_account_invitation
                WHERE email IN (:emails) AND expires_at > :now AND consumed_at IS NULL
                """, Map.of("emails", emails, "now", Timestamp.from(clock.instant())), rs -> {
            var outcome = switch (rs.getString("status")) {
                case "PENDING" -> InvitationOutcome.PENDING;
                case "DISABLED" -> InvitationOutcome.DISABLED;
                case "INVITED" -> InvitationOutcome.INVITED;
                default -> InvitationOutcome.EXISTING;
            };
            results.merge(rs.getString("address"), outcome, (a, b) -> a == InvitationOutcome.INVITED ? b : a);
        });
        return results;
    }

    public PageResponse<HandoverResource> handoverResources(String owner, boolean singleSpace, int page) {
        int size = 50;
        var params = Map.of("owner", owner, "single", singleSpace, "now", Timestamp.from(clock.instant()),
                "size", size, "offset", (long) page * size);
        String resources = """
                SELECT 'SPACE' AS kind, n.id, n.display_name AS name, '@' || n.slug AS coordinate,
                    EXISTS (SELECT 1 FROM namespace_ownership_transfer t WHERE t.namespace_id=n.id
                        AND t.status='PENDING' AND t.expires_at > :now AND t.reason IS NOT NULL) AS pending
                FROM namespace_member m JOIN namespace n ON n.id=m.namespace_id
                WHERE NOT :single AND n.type='TEAM' AND m.role='OWNER' AND m.user_id=:owner
                UNION ALL
                SELECT 'SKILL', s.id, coalesce(s.display_name,s.slug), '@' || n.slug || '/' || s.slug,
                    EXISTS (SELECT 1 FROM skill_ownership_transfer t WHERE t.skill_id=s.id
                        AND t.status IN ('AWAITING_OWNER','AWAITING_RECIPIENT') AND t.expires_at > :now)
                FROM skill s JOIN namespace n ON n.id=s.namespace_id
                WHERE s.owner_id=:owner AND n.type <> 'CATALOG' AND (NOT :single OR n.type='GLOBAL')
                """;
        var rows = jdbc.query(resources + " ORDER BY kind DESC, id LIMIT :size OFFSET :offset", params,
                (rs, i) -> new HandoverResource(Kind.valueOf(rs.getString("kind")), rs.getLong("id"),
                        rs.getString("name"), rs.getString("coordinate"), rs.getBoolean("pending")));
        Long count = jdbc.queryForObject("SELECT count(*) FROM (" + resources + ") all_resources", params, Long.class);
        return new PageResponse<>(rows, count, page, size);
    }

    public record ImpactItem(String kind, long id, String target, String contact) {}

    public PageResponse<ImpactItem> impact(String user, boolean single, int page) {
        String rows = """
                SELECT 'SPACE' AS kind,n.id,'@'||n.slug AS target,NULL AS contact
                FROM namespace_member m JOIN namespace n ON n.id=m.namespace_id
                WHERE NOT :single AND m.user_id=:id AND m.role='OWNER' AND n.type='TEAM'
                UNION ALL
                SELECT 'SKILL',s.id,'@'||n.slug||'/'||s.slug,NULL FROM skill s JOIN namespace n ON n.id=s.namespace_id
                WHERE s.owner_id=:id AND (NOT :single OR n.type='GLOBAL') AND n.type <> 'CATALOG'
                UNION ALL
                SELECT 'REVIEW',r.id,'@'||n.slug||' #'||r.id,author.display_name FROM review_task r
                JOIN namespace n ON n.id=r.namespace_id LEFT JOIN user_account author ON author.id=r.submitted_by
                WHERE r.status='PENDING' AND (r.submitted_by=:id OR (r.contribution_owner_id=:id
                    AND r.contribution_owner_approved_at IS NULL))
                UNION ALL
                SELECT 'PROMOTION',p.id,s.slug,NULL FROM promotion_request p JOIN skill s ON s.id=p.source_skill_id
                WHERE p.status='PENDING' AND p.submitted_by=:id
                UNION ALL
                SELECT 'REVOCATION',id,skill_slug,NULL FROM promotion_revocation_request
                WHERE status='PENDING' AND submitted_by=:id
                UNION ALL
                SELECT 'JOIN',r.id,'@'||n.slug,NULL FROM registry_namespace_join_request r JOIN namespace n ON n.id=r.namespace_id
                WHERE r.status='PENDING' AND r.applicant_id=:id
                UNION ALL
                SELECT 'SKILL_TRANSFER',t.id,'@'||t.namespace_slug||'/'||t.skill_slug,u.display_name
                FROM skill_ownership_transfer t LEFT JOIN user_account u ON u.id=CASE
                    WHEN t.status='AWAITING_OWNER' THEN t.original_owner_id ELSE t.recipient_id END
                WHERE t.status IN ('AWAITING_OWNER','AWAITING_RECIPIENT') AND t.expires_at>:now
                     AND :id IN (t.requester_id,t.original_owner_id,t.recipient_id)
                UNION ALL
                SELECT 'SPACE_TRANSFER',t.id,'@'||t.namespace_slug,u.display_name FROM namespace_ownership_transfer t
                LEFT JOIN user_account u ON u.id=t.recipient_id
                WHERE t.status='PENDING' AND t.expires_at>:now AND :id IN (t.owner_id,t.recipient_id,t.requester_id)
                """;
        int size = 10;
        var params = Map.of("id", user, "single", single, "now", Timestamp.from(clock.instant()),
                "size", size, "offset", (long) page * size);
        var items = jdbc.query(rows + " ORDER BY kind,id LIMIT :size OFFSET :offset", params,
                (rs, i) -> new ImpactItem(rs.getString("kind"), rs.getLong("id"),
                        rs.getString("target"), rs.getString("contact")));
        return new PageResponse<>(items, jdbc.queryForObject("SELECT COUNT(*) FROM (" + rows + ") items",
                params, Long.class), page, size);
    }

    public OffboardingSummary offboarding(String userId) {
        return jdbc.query("""
                SELECT (SELECT count(*) FROM skill WHERE owner_id = :id) AS skills,
                    (SELECT count(*) FROM namespace_member m JOIN namespace n ON n.id = m.namespace_id
                       WHERE m.user_id = :id AND m.role = 'OWNER' AND n.type = 'TEAM') AS spaces,
                    (SELECT count(*) FROM review_task WHERE status = 'PENDING'
                       AND (submitted_by = :id OR (contribution_owner_id = :id AND contribution_owner_approved_at IS NULL)))
                    + (SELECT count(*) FROM promotion_request WHERE status = 'PENDING' AND submitted_by = :id)
                    + (SELECT count(*) FROM promotion_revocation_request WHERE status = 'PENDING' AND submitted_by = :id)
                    + (SELECT count(*) FROM registry_namespace_join_request WHERE status = 'PENDING' AND applicant_id = :id)
                      AS reviews,
                    (SELECT count(*) FROM skill_ownership_transfer WHERE status IN ('AWAITING_OWNER','AWAITING_RECIPIENT')
                       AND expires_at > :now AND :id IN (requester_id, original_owner_id, recipient_id))
                    + (SELECT count(*) FROM namespace_ownership_transfer WHERE status = 'PENDING'
                       AND expires_at > :now AND :id IN (owner_id, recipient_id, requester_id)) AS transfers
                FROM user_account WHERE id = :id
                """, Map.of("id", userId, "now", Timestamp.from(clock.instant())),
                (rs, index) -> new OffboardingSummary(rs.getLong("skills"), rs.getLong("spaces"),
                        rs.getLong("reviews"), rs.getLong("transfers")))
                .stream().findFirst().orElseThrow(() -> new DomainNotFoundException("error.admin.user.notFound", userId));
    }
}

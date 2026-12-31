package com.iflytek.skillhub.service;

import com.iflytek.skillhub.domain.audit.AuditDetail;
import com.iflytek.skillhub.domain.audit.AuditLogService;
import com.iflytek.skillhub.domain.event.UserActivatedEvent;
import com.iflytek.skillhub.domain.registry.RegistryMode;
import com.iflytek.skillhub.domain.registry.RegistryModePolicy;
import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.dto.DefaultTeamPreview;
import jakarta.persistence.EntityManager;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** Database-side set operations keep membership changes and preview validation in the same transaction. */
@Service
public class DefaultTeamService {
    public enum Action { ENABLE, BACKFILL, DISABLE }

    private final RegistryModePolicy modes;
    private final EntityManager em;
    private final JdbcTemplate jdbc;
    private final AuditLogService audit;

    public DefaultTeamService(RegistryModePolicy modes, EntityManager em, JdbcTemplate jdbc, AuditLogService audit) {
        this.modes = modes;
        this.em = em;
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void enroll(UserActivatedEvent event) {
        if (event.reactivation() || modes.forMutation() != RegistryMode.ADVANCED) return;
        em.flush();
        jdbc.queryForList("""
                SELECT id FROM namespace WHERE default_team AND type='TEAM' AND status='ACTIVE'
                ORDER BY id FOR SHARE
                """, Long.class).forEach(id -> {
            int inserted = jdbc.update("""
                    INSERT INTO namespace_member(namespace_id, user_id, role, default_enrolled)
                    SELECT ?, id, 'MEMBER', true FROM user_account
                    WHERE id=? AND status='ACTIVE' AND NOT system_account
                    ON CONFLICT (namespace_id, user_id) DO NOTHING
                    """, id, event.userId());
            if (inserted > 0) audit.record(null, "DEFAULT_TEAM_ENROLL", "NAMESPACE", id, null, null, null,
                    AuditDetail.of("member", event.userId()));
        });
    }

    private static final String ELIGIBLE = """
            SELECT u.id AS user_id FROM user_account u
            WHERE u.status='ACTIVE' AND NOT u.system_account
              AND NOT EXISTS (SELECT 1 FROM namespace_member WHERE namespace_id=? AND user_id=u.id)
              AND NOT EXISTS (SELECT 1 FROM registry_namespace_join_request
                  WHERE namespace_id=? AND applicant_id=u.id AND status='PENDING')
            """;
    private static final String REMOVABLE = """
            namespace_id=? AND default_enrolled AND role='MEMBER' AND team_auto_publication_grant_id IS NULL
            """;

    private long resolve(String slug, boolean lock) {
        if ((lock ? modes.forMutation() : modes.current()) != RegistryMode.ADVANCED) {
            throw new DomainForbiddenException("error.defaultTeam.advanced");
        }
        return jdbc.queryForList("SELECT id FROM namespace WHERE slug=? AND type='TEAM' AND status='ACTIVE'"
                + (lock ? " FOR UPDATE" : ""), Long.class, slug).stream().findFirst()
                .orElseThrow(() -> new DomainConflictException("error.namespace.readonly", slug));
    }

    @Transactional(readOnly = true)
    public DefaultTeamPreview preview(String slug) {
        return inspect(resolve(slug, false));
    }

    // Include the exact membership sets, so an equal-sized change also invalidates a preview.
    private static final String SNAPSHOT = "WITH candidates AS (" + ELIGIBLE
            + "), revoked AS (SELECT user_id FROM namespace_member WHERE "
                + REMOVABLE + """
                ), preview AS (
                SELECT default_team, (SELECT count(*) FROM candidates), (SELECT count(*) FROM revoked),
                    md5(jsonb_build_array(id,default_team,
                        (SELECT jsonb_agg(user_id ORDER BY user_id) FROM candidates),
                        (SELECT jsonb_agg(user_id ORDER BY user_id) FROM revoked))::text) AS fingerprint
                FROM namespace WHERE id=?
                )
                """;

    private DefaultTeamPreview inspect(long id) {
        return jdbc.queryForObject(SNAPSHOT + "SELECT * FROM preview", (rs, i) -> new DefaultTeamPreview(rs.getBoolean(1),
                rs.getLong(2), rs.getLong(3), rs.getString(4)), id, id, id, id);
    }

    @Transactional
    public DefaultTeamPreview apply(String slug, Action action, String fingerprint, String actor) {
        long id = resolve(slug, true);
        DefaultTeamPreview before = inspect(id);
        if (!before.fingerprint().equals(fingerprint) || before.enabled() == (action == Action.ENABLE)) {
            throw changed();
        }
        int affected = 0;
        if (action == Action.BACKFILL) {
            // Evaluate the confirmed set and the actual INSERT against the same statement snapshot.
            affected = jdbc.update(SNAPSHOT + """
                    INSERT INTO namespace_member(namespace_id,user_id,role,default_enrolled)
                    SELECT ?, user_id, 'MEMBER', true FROM candidates
                    WHERE (SELECT fingerprint FROM preview) = ?
                    ON CONFLICT (namespace_id,user_id) DO NOTHING
                    """, id, id, id, id, id, fingerprint);
            if (affected != before.eligible()) throw changed();
        } else {
            jdbc.update("UPDATE namespace SET default_team=? WHERE id=?", action == Action.ENABLE, id);
            if (action == Action.DISABLE) {
                affected = jdbc.update("DELETE FROM namespace_member WHERE " + REMOVABLE, id);
                if (affected != before.removable()) throw changed();
            }
        }
        audit.record(actor, "DEFAULT_TEAM_" + action, "NAMESPACE", id, null, null, null,
                AuditDetail.of("affected", affected));
        return inspect(id);
    }

    private DomainConflictException changed() {
        return new DomainConflictException("error.defaultTeam.changed");
    }
}

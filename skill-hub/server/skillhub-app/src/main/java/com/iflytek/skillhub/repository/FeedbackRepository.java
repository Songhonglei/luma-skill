package com.iflytek.skillhub.repository;

import com.iflytek.skillhub.dto.FeedbackData.*;
import com.iflytek.skillhub.dto.PageResponse;
import com.iflytek.skillhub.domain.shared.exception.DomainNotFoundException;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/** The same current skill, version and membership predicates guard rows, counts and mutations. */
@Repository
public class FeedbackRepository {
    private final NamedParameterJdbcTemplate db;
    public FeedbackRepository(NamedParameterJdbcTemplate db) { this.db = db; }

    static final String LIVE = """
        s.status='ACTIVE' AND NOT s.hidden AND n.status <> 'ARCHIVED'
        AND (n.type='GLOBAL' OR NOT EXISTS (SELECT 1 FROM registry_operating_mode WHERE mode IN ('AGILE','STANDARD')))
        """;
    static final String PUBLISHED = """
        v.skill_id=s.id AND v.status='PUBLISHED' AND v.yanked_at IS NULL AND v.restricted_to_namespace_id IS NULL
        """;
    private static final String ACCESS = LIVE + " AND " + PUBLISHED + """
        AND (s.visibility='PUBLIC' OR (s.visibility='NAMESPACE_ONLY' AND m.user_id IS NOT NULL))
        """;
    private static final String FROM = """
        FROM skill_feedback f JOIN skill s ON s.id=f.skill_id JOIN namespace n ON n.id=s.namespace_id
        JOIN skill_version v ON v.id=f.version_id
        LEFT JOIN namespace_member m ON m.namespace_id=n.id AND m.user_id=:user
        LEFT JOIN user_account a ON a.id=f.author_id LEFT JOIN user_account o ON o.id=s.owner_id
        WHERE
        """ + ACCESS;
    private static final String SELECT = """
        SELECT f.*, n.slug AS ns,s.slug,v.version,s.owner_id,a.display_name AS author,o.display_name AS owner,
          (SELECT count(*) FROM feedback_reply WHERE feedback_id=f.id) AS replies,
          (SELECT count(*) FROM feedback_support WHERE feedback_id=f.id) AS supporters,
          EXISTS(SELECT 1 FROM feedback_support WHERE feedback_id=f.id AND user_id=:user) AS supported,
          (s.owner_id=:user OR m.role IN ('ADMIN','OWNER') OR :admin) AS manager
        """;
    public record Access(FeedbackRow row, String authorId, String ownerId, String body, Instant created) {}
    private static RowMapper<Access> mapper(String user) {
        return (r,i) -> new Access(new FeedbackRow(r.getLong("id"),r.getLong("skill_id"),r.getString("ns"),
                r.getString("slug"),r.getLong("version_id"),r.getString("version"),r.getString("kind"),
                r.getString("title"),r.getString("status"),r.getString("author"),r.getString("owner"),
                r.getTimestamp("updated_at").toInstant(),r.getInt("replies"),r.getInt("supporters"),
                r.getBoolean("supported"),user.equals(r.getString("author_id")),r.getBoolean("manager")),
                r.getString("author_id"),r.getString("owner_id"),r.getString("body"),r.getTimestamp("created_at").toInstant());
    }

    public long pending(String user) {
        return db.queryForObject("SELECT count(*) " + FROM +
                " AND s.owner_id=:user AND f.status IN ('OPEN','WORKING')",Map.of("user",user),Long.class);
    }

    public boolean stillParticipating(long id,String user) {
        return Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 " + FROM +
                " AND f.id=:id AND (s.owner_id=:user OR f.author_id=:user))",Map.of("id",id,"user",user),Boolean.class));
    }

    public PageResponse<FeedbackRow> list(String user, boolean admin, String scope, Long skill, Long version,
                                          String status, int page, int size) {
        var args = new MapSqlParameterSource("user", user).addValue("admin",admin);
        String where = FROM + switch (scope) {
            case "received" -> " AND s.owner_id=:user";
            case "submitted" -> " AND f.author_id=:user";
            case "skill" -> " AND f.skill_id=:skill";
            default -> throw new IllegalArgumentException();
        };
        args.addValue("skill",skill);
        if (version != null) { where += " AND f.version_id=:v"; args.addValue("v",version); }
        if (!status.equals("ALL")) { where += " AND f.status=:status"; args.addValue("status",status); }
        args.addValue("limit",size).addValue("offset",(long)page*size);
        var rows = db.query(SELECT + where + " ORDER BY f.updated_at DESC,f.id DESC LIMIT :limit OFFSET :offset",
                args, mapper(user)).stream().map(Access::row).toList();
        return new PageResponse<>(rows,db.queryForObject("SELECT count(*) "+where,args,Long.class),page,size);
    }

    public Access access(long id, String user, boolean admin, boolean lock) {
        return db.query(SELECT+FROM+" AND f.id=:id"+(lock ? " FOR UPDATE OF s,f" : ""),
                Map.of("id",id,"user",user,"admin",admin),mapper(user)).stream().findFirst()
                .orElseThrow(() -> new DomainNotFoundException("error.feedback.missing"));
    }

    public List<FeedbackVersion> versions(long skill, String user) {
        return db.query("""
                SELECT v.id,v.version FROM skill s JOIN namespace n ON n.id=s.namespace_id
                JOIN skill_version v ON v.skill_id=s.id
                LEFT JOIN namespace_member m ON m.namespace_id=n.id AND m.user_id=:user
                WHERE s.id=:skill AND
                """ + ACCESS + " ORDER BY v.published_at DESC,v.id DESC",Map.of("skill",skill,"user",user),
                (r,i) -> new FeedbackVersion(r.getLong(1),r.getString(2)));
    }

    public long create(CreateFeedback input, String user) {
        var args = Map.of("skill",input.skillId(),"version",input.versionId(),"user",user,
                "kind",input.kind().name(),"title",input.title().strip(),"body",input.body().strip());
        return db.query("""
                INSERT INTO skill_feedback(skill_id,version_id,author_id,kind,title,body)
                SELECT s.id,v.id,:user,:kind,:title,:body FROM skill s JOIN namespace n ON n.id=s.namespace_id
                JOIN skill_version v ON v.id=:version
                LEFT JOIN namespace_member m ON m.namespace_id=n.id AND m.user_id=:user
                WHERE s.id=:skill AND
                """ + ACCESS + " RETURNING id",args,(r,i)->r.getLong(1)).stream().findFirst()
                .orElseThrow(() -> new DomainNotFoundException("error.feedback.missing"));
    }

    public List<FeedbackReply> replies(long id) {
        return db.query("""
                SELECT r.*,u.display_name,v.version FROM feedback_reply r
                LEFT JOIN user_account u ON u.id=r.actor_id
                LEFT JOIN skill_version v ON v.id=r.fixed_version_id AND v.status='PUBLISHED'
                    AND v.restricted_to_namespace_id IS NULL AND v.yanked_at IS NULL
                WHERE r.feedback_id=:id ORDER BY r.id
                """, Map.of("id",id), (r,i)->new FeedbackReply(r.getLong("id"),r.getString("display_name"),
                r.getString("action"),r.getString("body"),r.getString("version"),r.getTimestamp("created_at").toInstant()));
    }

    public void support(long id, String user, boolean add) {
        db.update(add ? "INSERT INTO feedback_support VALUES (:id,:user) ON CONFLICT DO NOTHING"
                : "DELETE FROM feedback_support WHERE feedback_id=:id AND user_id=:user",Map.of("id",id,"user",user));
    }

    public void change(long id, String user, ChangeFeedback input, String status) {
        var args = new MapSqlParameterSource("id",id).addValue("user",user).addValue("status",status)
                .addValue("body",input.body()==null ? "" : input.body().strip()).addValue("action",input.action().name())
                .addValue("fix",input.fixedVersionId(),java.sql.Types.BIGINT);
        db.update("""
                INSERT INTO feedback_reply(feedback_id,actor_id,action,body,fixed_version_id)
                VALUES (:id,:user,:action,:body,:fix)
                """,args);
        db.update("""
                UPDATE skill_feedback SET status=:status, updated_at=now(),
                  fixed_version_id=CASE WHEN :action='REPLY' THEN fixed_version_id ELSE :fix END WHERE id=:id
                """,args);
    }
}

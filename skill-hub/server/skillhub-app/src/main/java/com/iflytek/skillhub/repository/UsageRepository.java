package com.iflytek.skillhub.repository;

import com.iflytek.skillhub.auth.rbac.RbacService;
import com.iflytek.skillhub.domain.shared.exception.DomainBadRequestException;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.dto.UsageData.*;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Scoped reporting projections. Search is a separate site-wide dataset with its own permission. */
@Repository
public class UsageRepository {
    private final NamedParameterJdbcTemplate db;
    private final RbacService roles;
    public UsageRepository(NamedParameterJdbcTemplate db,RbacService roles) {
        this.db=db;
        this.roles=roles;
    }

    @Transactional(propagation=Propagation.REQUIRES_NEW,timeout=2)
    public void record(UUID id,String kind,long skill,long version,String source,String term,boolean empty) {
        db.update("""
            INSERT INTO usage_event(event_id,kind,skill_id,version_id,source,term,empty_result)
            VALUES(:id,:kind,:skill,:version,:source,
                CASE WHEN :kind='SEARCH' AND (SELECT terms_enabled FROM usage_settings WHERE id=1)
                     THEN :term ELSE '' END,:empty)
            ON CONFLICT DO NOTHING
            """,Map.of("id",id,"kind",kind,"skill",skill,"version",version,"source",source,"term",term,"empty",empty));
    }

    public void receipt(InstallReceipt receipt,String user) {
        // Accept only an accessible, downloadable version. Never trust client-provided skill or scope.
        db.update("""
            INSERT INTO usage_event(event_id,kind,skill_id,version_id,source)
            SELECT :event,'INSTALL',s.id,v.id,'cli' FROM skill_version v JOIN skill s ON s.id=v.skill_id
            JOIN namespace n ON n.id=s.namespace_id
            WHERE v.id=:version AND v.download_ready AND
            """+FeedbackRepository.LIVE+" AND "+FeedbackRepository.PUBLISHED+"""
            AND (s.visibility='PUBLIC' OR s.owner_id=:user OR
                (s.visibility='NAMESPACE_ONLY' AND EXISTS (SELECT 1 FROM namespace_member m
                    WHERE m.user_id=:user AND m.namespace_id=s.namespace_id)))
            ON CONFLICT DO NOTHING
            """, Map.of("event",receipt.eventId(),"version",receipt.versionId(),"user",user));
    }

    @Transactional
    public void rollup() {
        // Claim and aggregate atomically across replicas. The view includes unrolled rows meanwhile.
        db.getJdbcTemplate().update("""
            WITH batch AS (
              UPDATE usage_event SET rolled=true WHERE event_id IN (
                SELECT event_id FROM usage_event WHERE NOT rolled ORDER BY event_time FOR UPDATE SKIP LOCKED
              ) RETURNING *
            )
            INSERT INTO usage_hour(bucket,kind,skill_id,version_id,source,term,empty_result,amount)
            SELECT date_trunc('hour',event_time,'UTC'),kind,skill_id,version_id,source,term,empty_result,count(*)
            FROM batch GROUP BY 1,2,3,4,5,6,7
            ON CONFLICT(bucket,kind,skill_id,version_id,source,term,empty_result)
            DO UPDATE SET amount=usage_hour.amount+excluded.amount
            """);
        db.getJdbcTemplate().update("DELETE FROM usage_event WHERE rolled AND event_time < now()-interval '90 days'");
        db.getJdbcTemplate().update("DELETE FROM usage_hour WHERE bucket < now()-interval '24 months'");
    }

    private static Long nullableCount(java.sql.ResultSet row,int index) throws java.sql.SQLException {
        long count=row.getLong(index);
        return row.wasNull() ? null : count;
    }

    private static void range(int days) {
        if (days!=7 && days!=30 && days!=90) throw new DomainBadRequestException("error.badRequest");
    }

    private static final String PERIOD = " bucket >= date_trunc('day',now(),'UTC') - (:days-1)*interval '1 day' ";
    private Instant start() {
        return db.getJdbcTemplate().queryForObject("SELECT started_at FROM usage_settings WHERE id=1",
                java.sql.Timestamp.class).toInstant();
    }

    public SearchReport search(String user,int days) {
        if (Collections.disjoint(roles.getUserRoleCodes(user), Set.of("SKILL_ADMIN","SUPER_ADMIN")))
            throw new DomainForbiddenException("error.forbidden");
        range(days);
        var args=Map.of("days",days);
        boolean enabled=Boolean.TRUE.equals(db.getJdbcTemplate().queryForObject(
                "SELECT terms_enabled FROM usage_settings WHERE id=1",Boolean.class));
        String where=" FROM usage_totals WHERE kind='SEARCH' AND "+PERIOD;
        var terms=enabled ? db.query("""
                SELECT term,sum(amount) AS total,coalesce(sum(amount) FILTER (WHERE empty_result),0)
                """+where+"""
                AND term<>'' GROUP BY term HAVING sum(amount)>=5 ORDER BY total DESC,term LIMIT 30
                """,args,(r,i)->new PopularTerm(r.getString(1),r.getLong(2),r.getLong(3))) : List.<PopularTerm>of();
        Instant since=start();
        return db.queryForObject("""
                SELECT sum(amount),sum(amount) FILTER (WHERE empty_result),
                    sum(amount) FILTER (WHERE source='semantic'),sum(amount) FILTER (WHERE source='fallback')
                """+where,args,(r,i)->new SearchReport(Instant.now(),since,days,enabled,r.getLong(1),r.getLong(2),
                    r.getLong(3),r.getLong(4),terms));
    }

    public void setTerms(String user,boolean enabled) {
        if (!roles.getUserRoleCodes(user).contains("SUPER_ADMIN")) throw new DomainForbiddenException("error.forbidden");
        db.update("UPDATE usage_settings SET terms_enabled=:enabled,changed_by=:user,changed_at=now() WHERE id=1",
                Map.of("enabled",enabled,"user",user));
    }

    @Transactional(readOnly=true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public UsageReport report(String user,String scope,long skill,int days) {
        range(days);
        var codes=roles.getUserRoleCodes(user);
        boolean superAdmin=codes.contains("SUPER_ADMIN");
        boolean skillAdmin=codes.contains("SKILL_ADMIN");
        String single="NOT EXISTS (SELECT 1 FROM registry_operating_mode WHERE mode IN ('STANDARD','AGILE'))";
        List<UsageSpace> spaces=db.query("""
                SELECT n.id,n.display_name FROM namespace n WHERE n.status<>'ARCHIVED' AND
                """+single+"""
                AND (:super OR (n.type='GLOBAL' AND :admin) OR EXISTS (SELECT 1 FROM namespace_member m
                    WHERE m.user_id=:user AND m.namespace_id=n.id AND m.role IN ('OWNER','ADMIN')))
                ORDER BY n.display_name,n.id
                """,Map.of("user",user,"super",superAdmin,"admin",skillAdmin),
                (r,i)->new UsageSpace(r.getLong(1),r.getString(2)));
        long namespace=0;
        if (!scope.equals("mine") && !scope.equals("all")) {
            try { namespace=Long.parseLong(scope); } catch (NumberFormatException ex) {
                throw new DomainBadRequestException("error.badRequest");
            }
            long id=namespace;
            if (id<=0 || spaces.stream().noneMatch(s->s.id()==id)) throw new DomainForbiddenException("error.forbidden");
        }
        if (scope.equals("all") && !superAdmin && !skillAdmin) throw new DomainForbiddenException("error.forbidden");
        var args=Map.of("days",days,"user",user,"ns",namespace,"skill",skill);
        String permission=scope.equals("mine") ? "s.owner_id=:user" :
                "s.visibility<>'PRIVATE' AND "+(namespace>0 ? "n.id=:ns" : superAdmin ? "true" : "n.type='GLOBAL'");
        String visible="WITH visible AS (SELECT s.id,n.slug||'/'||s.slug AS coordinate,s.display_name FROM skill s "
                +"JOIN namespace n ON n.id=s.namespace_id WHERE "+FeedbackRepository.LIVE+" AND "+permission+") ";
        String events=visible+", events AS (SELECT e.* FROM usage_totals e JOIN visible s ON e.skill_id=s.id "
                +"WHERE e.kind<>'SEARCH' AND "+PERIOD+" AND (:skill=0 OR e.skill_id=:skill)) ";
        var rows=db.query(visible+"""
                , totals AS (
                  SELECT skill_id,sum(amount) FILTER (WHERE kind='DOWNLOAD') AS downloads,
                    sum(amount) FILTER (WHERE kind='INSTALL') AS installs,
                    sum(amount) FILTER (WHERE kind='STAR') AS stars,
                    sum(amount) FILTER (WHERE kind='SUBSCRIBE') AS subscriptions
                  FROM usage_totals WHERE skill_id IN (SELECT id FROM visible) AND kind<>'SEARCH' AND
                """ + PERIOD + """
                  GROUP BY skill_id
                ), issues AS (
                  SELECT f.skill_id,count(*) AS pending FROM skill_feedback f JOIN skill_version v ON v.id=f.version_id
                  WHERE f.skill_id IN (SELECT id FROM visible) AND f.status IN ('OPEN','WORKING') AND v.status='PUBLISHED' AND v.yanked_at IS NULL
                    AND v.restricted_to_namespace_id IS NULL GROUP BY f.skill_id
                )
                SELECT s.*,t.downloads,t.installs,t.stars,t.subscriptions,i.pending
                FROM visible s LEFT JOIN totals t ON t.skill_id=s.id LEFT JOIN issues i ON i.skill_id=s.id
                ORDER BY coalesce(t.downloads,0) DESC, s.id DESC
                """,args,(r,i)->new UsageSkill(r.getLong("id"),r.getString("coordinate"),r.getString("display_name"),
                        r.getLong("downloads"),nullableCount(r,5),r.getLong("stars"),
                        r.getLong("subscriptions"),r.getLong("pending")));
        if (skill!=0 && rows.stream().noneMatch(s->s.id()==skill)) throw new DomainForbiddenException("error.forbidden");
        var trend=db.query(events+"""
                SELECT to_char(bucket AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,
                  sum(amount) FILTER (WHERE kind='DOWNLOAD'),sum(amount) FILTER (WHERE kind='INSTALL')
                FROM events GROUP BY 1 ORDER BY 1
                """,args,(r,i)->new UsageDay(r.getString(1),r.getLong(2),nullableCount(r,3)));
        var versions=skill==0 ? List.<UsageVersion>of() : db.query(events+"""
                SELECT v.version,sum(e.amount) FILTER (WHERE e.kind='DOWNLOAD'),sum(e.amount) FILTER (WHERE e.kind='INSTALL')
                FROM events e JOIN skill_version v ON v.id=e.version_id WHERE v.restricted_to_namespace_id IS NULL
                GROUP BY v.id,v.version ORDER BY v.id DESC
                """,args,(r,i)->new UsageVersion(r.getString(1),r.getLong(2),nullableCount(r,3)));
        var sources=db.query(events+"""
                SELECT source,sum(amount) FILTER (WHERE kind='DOWNLOAD'),sum(amount) FILTER (WHERE kind='INSTALL')
                FROM events WHERE source<>'' GROUP BY source ORDER BY source
                """,args,(r,i)->new UsageSource(r.getString(1),r.getLong(2),r.getLong(3)));
        return new UsageReport(Instant.now(),start(),days,spaces,trend,rows,versions,sources);
    }
}

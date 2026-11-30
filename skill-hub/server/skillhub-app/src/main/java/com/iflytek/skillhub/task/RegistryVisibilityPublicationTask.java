package com.iflytek.skillhub.task;

import com.iflytek.skillhub.domain.review.ReviewService;
import com.iflytek.skillhub.domain.shared.exception.DomainBadRequestException;
import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class RegistryVisibilityPublicationTask {
    private static final Logger log = LoggerFactory.getLogger(RegistryVisibilityPublicationTask.class);
    private final JdbcTemplate jdbc;
    private final ReviewService reviews;
    private final AtomicLong lastExamined = new AtomicLong();

    public RegistryVisibilityPublicationTask(JdbcTemplate jdbc, ReviewService reviews) {
        this.jdbc = jdbc;
        this.reviews = reviews;
    }

    @Scheduled(fixedDelayString = "${skillhub.registry.visibility-delay-ms:15000}")
    public void publishReadyScopes() {
        var ids = jdbc.queryForList("""
                SELECT r.id FROM review_task r JOIN security_audit a ON a.task_id=r.visibility_scan_task_id
                WHERE r.registry_mode='AGILE' AND r.status='PENDING' AND r.requested_visibility IS NOT NULL
                    AND a.scanned_at IS NOT NULL AND a.verdict='SAFE' AND a.failure_reason IS NULL AND a.deleted_at IS NULL
                    AND r.id > ? ORDER BY r.id LIMIT 50
                """, Long.class, lastExamined.get());
        if (ids.isEmpty()) {
            lastExamined.set(0L);
            return;
        }
        for (long id : ids) {
            lastExamined.set(id);
            try {
                reviews.approveAgileVisibility(id);
            } catch (DomainBadRequestException | DomainConflictException | java.util.ConcurrentModificationException pending) {
                log.debug("Agile visibility approval pending for review {}", id);
            }
        }
    }
}

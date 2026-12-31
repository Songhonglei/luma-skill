package com.iflytek.skillhub.dto;

import java.time.Instant;

public record AdminAlertResponse(long id, String subjectType, String title, String namespace, String slug,
                                 String version, Instant occurredAt, String submitter,
                                 ContactRole contactRole, String contactName, String ownerId) {
    public enum Category { WAITING_OVER_DAY, WITHOUT_REVIEWER, SCAN_FAILED, SCAN_TIMEOUT, INACTIVE_OWNER, OVERDUE_HANDOVER }

    public enum ContactRole { SKILL_OWNER, SPACE_REVIEWER, SPACE_OWNER, PLATFORM_REVIEWER, SCAN_OPERATOR, SUPER_ADMIN }

    public record AdminAlertSummaryResponse(long waitingOverDay, long withoutReviewer, long scanFailed,
                                            long scanTimeout, long scanTimeoutSeconds, long inactiveOwner, long overdueHandover) {}
}

package com.iflytek.skillhub.compat;

import com.iflytek.skillhub.compat.dto.ClawHubSkillResponse;
import com.iflytek.skillhub.domain.security.SecurityAudit;
import com.iflytek.skillhub.domain.security.SecurityAuditRepository;
import com.iflytek.skillhub.domain.security.SecurityVerdict;
import com.iflytek.skillhub.domain.skill.SkillVersion;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
class ClawHubModerationService {
    private final SecurityAuditRepository securityAudits;

    ClawHubModerationService(SecurityAuditRepository securityAudits) {
        this.securityAudits = securityAudits;
    }

    ClawHubSkillResponse.ModerationInfo forVersion(SkillVersion version) {
        if (version == null) {
            return moderation("pending", false, false);
        }
        return switch (version.getStatus()) {
            case SCAN_FAILED -> moderation("blocked", false, false, "scan_failed");
            case REJECTED -> moderation("rejected", false, false, "rejected");
            case YANKED -> moderation("blocked", false, false, "yanked");
            case PUBLISHED -> publishedModeration(version.getId());
            default -> moderation("pending", false, false);
        };
    }

    // A privileged release can be published before the scanner returns.
    private ClawHubSkillResponse.ModerationInfo publishedModeration(Long versionId) {
        List<SecurityAudit> audits = securityAudits.findLatestActiveByVersionId(versionId);
        if (audits.stream().anyMatch(a -> completed(a) && (a.getVerdict() == SecurityVerdict.DANGEROUS
                || a.getVerdict() == SecurityVerdict.BLOCKED))) {
            return moderation("blocked", true, true, "scan_blocked");
        }
        if (audits.stream().anyMatch(a -> completed(a) && a.getVerdict() == SecurityVerdict.SUSPICIOUS)) {
            return moderation("suspicious", true, false, "scan_suspicious");
        }
        if (audits.stream().anyMatch(a -> a.getFailureReason() != null)) {
            return moderation("blocked", false, false, "scan_failed");
        }
        if (audits.isEmpty() || audits.stream().anyMatch(a -> !completed(a) || a.getVerdict() != SecurityVerdict.SAFE)) {
            return moderation("pending", false, false);
        }
        return moderation("clean", false, false);
    }

    private static boolean completed(SecurityAudit audit) {
        return audit.getScannedAt() != null && audit.getFailureReason() == null;
    }

    private static ClawHubSkillResponse.ModerationInfo moderation(String verdict, boolean suspicious,
                                                                boolean malwareBlocked, String... reasons) {
        return new ClawHubSkillResponse.ModerationInfo(suspicious, malwareBlocked, verdict, reasons, null, null, null);
    }
}

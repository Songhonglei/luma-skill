package com.iflytek.skillhub.dto;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;

public final class FeedbackData {
    private FeedbackData() {}
    public enum Kind { BUG, SUGGESTION, DOCS, OTHER }
    public enum Action { REPLY, START, RESOLVE, CLOSE, REOPEN, SUPPORT, UNSUPPORT }
    public record CreateFeedback(@Positive long skillId, @Positive long versionId, @NotNull Kind kind,
                                 @NotBlank @Size(max=120) String title, @NotBlank @Size(max=4000) String body) {}
    public record ChangeFeedback(@NotNull Action action, @Size(max=4000) String body, Long fixedVersionId) {}
    public record FeedbackRow(long id, long skillId, String namespace, String slug, long versionId, String version,
                              String kind, String title, String status, String author, String owner, Instant updatedAt,
                              int replies, int supporters, boolean supported, boolean mine, boolean manager) {}
    public record FeedbackReply(long id, String actor, String action, String body, String fixedVersion, Instant createdAt) {}
    public record FeedbackVersion(long id, String version) {}
    public record FeedbackThread(FeedbackRow issue, String body, Instant createdAt,
                                 List<FeedbackReply> replies, List<FeedbackVersion> fixes) {}
    public record FeedbackNotice(String recipient, long issue, long skill, String action) {}
}

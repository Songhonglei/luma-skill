package com.iflytek.skillhub.dto;

/** Counts only. Account administrators do not implicitly have read access to private resources. */
public record OffboardingSummary(long skills, long ownedSpaces, long pendingReviews, long pendingTransfers) {}

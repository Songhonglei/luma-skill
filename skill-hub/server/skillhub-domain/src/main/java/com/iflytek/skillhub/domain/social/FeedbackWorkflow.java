package com.iflytek.skillhub.domain.social;

import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;

public final class FeedbackWorkflow {
    private FeedbackWorkflow() {}
    public static String next(String status, String action, boolean author, boolean manager) {
        boolean active = status.equals("OPEN") || status.equals("WORKING");
        if (!manager && (!author || action.equals("START") || action.equals("RESOLVE"))) {
            throw new DomainForbiddenException("error.forbidden");
        }
        return switch (action) {
            case "REPLY" -> status;
            case "START" -> require(status.equals("OPEN"), "WORKING");
            case "RESOLVE" -> require(active, "RESOLVED");
            case "CLOSE" -> require(active, "CLOSED");
            case "REOPEN" -> require(!active, "OPEN");
            default -> throw new IllegalArgumentException();
        };
    }
    private static String require(boolean valid, String next) {
        if (!valid) throw new DomainConflictException("error.feedback.changed");
        return next;
    }
}

package com.iflytek.skillhub.listener;

import com.iflytek.skillhub.dto.FeedbackData.FeedbackNotice;
import com.iflytek.skillhub.notification.domain.NotificationCategory;
import com.iflytek.skillhub.notification.service.NotificationService;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class FeedbackNotificationListener {
    private final NotificationService notifications;
    private final com.iflytek.skillhub.repository.FeedbackRepository feedback;
    public FeedbackNotificationListener(NotificationService notifications, com.iflytek.skillhub.repository.FeedbackRepository feedback) {
        this.notifications=notifications;
        this.feedback=feedback;
    }

    @TransactionalEventListener
    public void notifyFeedback(FeedbackNotice event) {
        if (!feedback.stillParticipating(event.issue(),event.recipient())) return;
        notifications.create(event.recipient(), NotificationCategory.FEEDBACK, "FEEDBACK_"+event.action(),
                "Skill feedback", "{\"skillId\":"+event.skill()+"}", "FEEDBACK", event.issue());
    }
}

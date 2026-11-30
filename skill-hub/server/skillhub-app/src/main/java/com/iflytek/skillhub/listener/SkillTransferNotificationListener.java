package com.iflytek.skillhub.listener;

import com.iflytek.skillhub.domain.event.SkillTransferNotice;
import com.iflytek.skillhub.notification.domain.NotificationCategory;
import com.iflytek.skillhub.notification.service.NotificationService;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class SkillTransferNotificationListener {
    private final NotificationService notifications;

    public SkillTransferNotificationListener(NotificationService notifications) {
        this.notifications = notifications;
    }

    @TransactionalEventListener
    public void onTransfer(SkillTransferNotice event) {
        notifications.create(event.recipientId(), NotificationCategory.REVIEW, "SKILL_TRANSFER_" + event.status(),
                "Skill transfer", event.outgoing() ? "{\"outgoing\":true}" : "{}", "SKILL_TRANSFER", event.transferId());
    }
}

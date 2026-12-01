package com.iflytek.skillhub.listener;

import com.iflytek.skillhub.domain.event.NamespaceTransferNotice;
import com.iflytek.skillhub.notification.domain.NotificationCategory;
import com.iflytek.skillhub.notification.service.NotificationService;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class NamespaceTransferNotificationListener {
    private final NotificationService notifications;

    public NamespaceTransferNotificationListener(NotificationService notifications) {
        this.notifications = notifications;
    }

    @TransactionalEventListener
    public void onTransfer(NamespaceTransferNotice event) {
        notifications.create(event.userId(), NotificationCategory.REVIEW, "NAMESPACE_TRANSFER_" + event.status(),
                "Space ownership transfer", event.outgoing() ? "{\"outgoing\":true}" : "{}",
                "NAMESPACE_TRANSFER", event.transferId());
    }
}

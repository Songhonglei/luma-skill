package com.iflytek.skillhub.service;

import com.iflytek.skillhub.domain.namespace.NamespaceOwnershipTransferService;
import com.iflytek.skillhub.domain.registry.RegistryModePolicy;
import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import com.iflytek.skillhub.domain.shared.exception.LocalizedDomainException;
import com.iflytek.skillhub.domain.skill.SkillOwnershipTransferService;
import com.iflytek.skillhub.domain.user.UserAccountRepository;
import com.iflytek.skillhub.domain.user.UserStatus;
import com.iflytek.skillhub.dto.HandoverBatch;
import com.iflytek.skillhub.dto.HandoverBatch.HandoverResource;
import com.iflytek.skillhub.dto.HandoverBatch.HandoverResult;
import com.iflytek.skillhub.dto.PageResponse;
import com.iflytek.skillhub.repository.AdminMemberQueryRepository;
import com.iflytek.skillhub.repository.AdminMemberQueryRepository.ImpactItem;
import java.util.List;
import java.util.Locale;
import org.springframework.context.MessageSource;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.TransactionException;

@Service
public class OffboardingService {
    private final AdminMemberQueryRepository queries;
    private final RegistryModePolicy modes;
    private final UserAccountRepository users;
    private final SkillOwnershipTransferService skills;
    private final NamespaceOwnershipTransferService spaces;
    private final MessageSource messages;

    public OffboardingService(AdminMemberQueryRepository queries, RegistryModePolicy modes,
            UserAccountRepository users, SkillOwnershipTransferService skills,
            NamespaceOwnershipTransferService spaces, MessageSource messages) {
        this.queries = queries;
        this.modes = modes;
        this.users = users;
        this.skills = skills;
        this.spaces = spaces;
        this.messages = messages;
    }

    public PageResponse<ImpactItem> impact(String owner, int page) {
        return queries.impact(owner, modes.singleSpace(), page);
    }

    public PageResponse<HandoverResource> resources(String owner, int page) {
        if (users.findById(owner).filter(u -> u.getStatus() == UserStatus.DISABLED && !u.isSystemAccount()).isEmpty()) {
            throw new DomainConflictException("error.offboarding.disabled");
        }
        return queries.handoverResources(owner, modes.singleSpace(), page);
    }

    // Each domain call has its own transaction and revalidates the owner under lock.
    public List<HandoverResult> submit(String owner, String actor, HandoverBatch batch, Locale locale) {
        return batch.items().stream().distinct().map(item -> {
            try {
                long requestId = switch (item.kind()) {
                    case SKILL -> skills.handover(item.id(), actor, owner, batch.recipientId(), batch.reason()).id();
                    case SPACE -> spaces.handover(item.id(), actor, owner, batch.recipientId(), batch.reason()).id();
                };
                return new HandoverResult(item.kind(), item.id(), requestId, null);
            } catch (LocalizedDomainException ex) {
                return new HandoverResult(item.kind(), item.id(), null,
                        messages.getMessage(ex.messageCode(), ex.messageArgs(), locale));
            } catch (DataAccessException | TransactionException ex) {
                return new HandoverResult(item.kind(), item.id(), null,
                        messages.getMessage("error.offboarding.failed", null, locale));
            }
        }).toList();
    }
}

package com.iflytek.skillhub.service;

import com.iflytek.skillhub.auth.rbac.RbacService;
import com.iflytek.skillhub.domain.shared.exception.DomainBadRequestException;
import com.iflytek.skillhub.domain.social.FeedbackWorkflow;
import com.iflytek.skillhub.dto.FeedbackData.*;
import com.iflytek.skillhub.dto.PageResponse;
import com.iflytek.skillhub.repository.FeedbackRepository;
import java.util.*;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class FeedbackService {
    private final FeedbackRepository feedback;
    private final RbacService roles;
    private final ApplicationEventPublisher events;

    public FeedbackService(FeedbackRepository feedback, RbacService roles, ApplicationEventPublisher events) {
        this.feedback=feedback;
        this.roles=roles;
        this.events=events;
    }

    private boolean admin(String user) {
        var codes = roles.getUserRoleCodes(user);
        return codes.contains("SKILL_ADMIN") || codes.contains("SUPER_ADMIN");
    }

    public long pending(String user) { return feedback.pending(user); }

    public PageResponse<FeedbackRow> list(String user, String scope, Long skill, Long version, String status,
                                          int page, int size) {
        if (!Set.of("received","submitted","skill").contains(scope) || ("skill".equals(scope) && skill==null)
                || !Set.of("ALL","OPEN","WORKING","CLOSED","RESOLVED").contains(status)
                || page<0 || size<1 || size>100) throw new DomainBadRequestException("error.badRequest");
        return feedback.list(user,admin(user),scope,skill,version,status,page,size);
    }

    @Transactional(readOnly=true)
    public FeedbackThread thread(long id,String user) {
        var access = feedback.access(id,user,admin(user),false);
        return new FeedbackThread(access.row(),access.body(),access.created(),feedback.replies(id),
                access.row().manager() ? feedback.versions(access.row().skillId(),user) : List.of());
    }

    @Transactional
    public long create(CreateFeedback input,String user) {
        long id = feedback.create(input,user);
        var access = feedback.access(id,user,false,false);
        if (!user.equals(access.ownerId())) events.publishEvent(new FeedbackNotice(access.ownerId(),id,input.skillId(),"NEW"));
        return id;
    }

    @Transactional
    public void change(long id,ChangeFeedback input,String user) {
        var current=feedback.access(id,user,admin(user),true);
        var row=current.row();
        Action action=input.action();
        if (action==Action.SUPPORT || action==Action.UNSUPPORT) {
            if (row.mine()) throw new DomainBadRequestException("error.badRequest");
            feedback.support(id,user,action==Action.SUPPORT);
            return;
        }
        String next=FeedbackWorkflow.next(row.status(),action.name(),row.mine(),row.manager());
        if ((action==Action.REPLY || action==Action.CLOSE) && (input.body()==null || input.body().isBlank()))
            throw new DomainBadRequestException("error.badRequest");
        if (input.fixedVersionId()!=null && (action!=Action.RESOLVE || feedback.versions(row.skillId(),user).stream()
                .noneMatch(v -> v.id()==input.fixedVersionId()))) throw new DomainBadRequestException("error.badRequest");
        feedback.change(id,user,input,next);
        for (String recipient : new HashSet<>(List.of(current.authorId(),current.ownerId()))) {
            if (!user.equals(recipient)) events.publishEvent(new FeedbackNotice(recipient,id,row.skillId(),action.name()));
        }
    }
}

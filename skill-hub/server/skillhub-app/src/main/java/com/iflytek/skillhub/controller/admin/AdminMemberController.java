package com.iflytek.skillhub.controller.admin;

import com.iflytek.skillhub.auth.rbac.PlatformPrincipal;
import com.iflytek.skillhub.controller.BaseApiController;
import com.iflytek.skillhub.dto.ApiResponse;
import com.iflytek.skillhub.dto.ApiResponseFactory;
import com.iflytek.skillhub.dto.MemberInvitationBatch;
import com.iflytek.skillhub.dto.MemberInvitationBatch.MemberInvitationResult;
import com.iflytek.skillhub.dto.OffboardingSummary;
import com.iflytek.skillhub.repository.AdminMemberQueryRepository;
import com.iflytek.skillhub.service.AdminInvitationBatchService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/users")
@PreAuthorize("hasAnyRole('USER_ADMIN', 'SUPER_ADMIN')")
public class AdminMemberController extends BaseApiController {
    private final AdminInvitationBatchService invitations;
    private final AdminMemberQueryRepository queries;

    public AdminMemberController(AdminInvitationBatchService invitations, AdminMemberQueryRepository queries,
                                 ApiResponseFactory responseFactory) {
        super(responseFactory);
        this.invitations = invitations;
        this.queries = queries;
    }

    @PostMapping("/invitations/preview")
    public ApiResponse<List<MemberInvitationResult>> previewInvitations(@Valid @RequestBody MemberInvitationBatch batch) {
        return ok("response.success.read", invitations.preview(batch));
    }

    @PostMapping("/invitations/batch")
    public ApiResponse<List<MemberInvitationResult>> createInvitations(@Valid @RequestBody MemberInvitationBatch batch,
                                                                      @AuthenticationPrincipal PlatformPrincipal actor) {
        return ok("response.success.created", invitations.create(batch, actor.userId()));
    }

    @GetMapping("/{userId}/offboarding")
    public ApiResponse<OffboardingSummary> offboarding(@PathVariable String userId) {
        return ok("response.success.read", queries.offboarding(userId));
    }
}

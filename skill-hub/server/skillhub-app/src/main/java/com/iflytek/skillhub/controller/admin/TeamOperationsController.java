package com.iflytek.skillhub.controller.admin;

import com.iflytek.skillhub.auth.rbac.PlatformPrincipal;
import com.iflytek.skillhub.controller.BaseApiController;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.dto.ApiResponse;
import com.iflytek.skillhub.dto.ApiResponseFactory;
import com.iflytek.skillhub.dto.DefaultTeamPreview;
import com.iflytek.skillhub.dto.HandoverBatch;
import com.iflytek.skillhub.dto.HandoverBatch.HandoverResource;
import com.iflytek.skillhub.dto.HandoverBatch.HandoverResult;
import com.iflytek.skillhub.dto.PageResponse;
import com.iflytek.skillhub.service.DefaultTeamService;
import com.iflytek.skillhub.service.OffboardingService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import com.iflytek.skillhub.repository.AdminMemberQueryRepository.ImpactItem;
import java.util.List;
import java.util.Locale;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class TeamOperationsController extends BaseApiController {
    public record DefaultTeamChange(@NotNull DefaultTeamService.Action action, @NotBlank String fingerprint) {}

    private final DefaultTeamService teams;
    private final OffboardingService handovers;

    public TeamOperationsController(DefaultTeamService teams, OffboardingService handovers, ApiResponseFactory responses) {
        super(responses);
        this.teams = teams;
        this.handovers = handovers;
    }

    @GetMapping("/namespaces/{slug}/default-team")
    public ApiResponse<DefaultTeamPreview> previewDefaultTeam(@PathVariable String slug,
            @AuthenticationPrincipal PlatformPrincipal principal) {
        actor(principal);
        return ok("response.success.read", teams.preview(slug));
    }

    @PutMapping("/namespaces/{slug}/default-team")
    public ApiResponse<DefaultTeamPreview> applyDefaultTeam(@PathVariable String slug,
            @Valid @RequestBody DefaultTeamChange change, @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.updated", teams.apply(slug, change.action(), change.fingerprint(), actor(principal)));
    }

    @GetMapping("/users/{userId}/offboarding/items")
    public ApiResponse<PageResponse<ImpactItem>> impact(@PathVariable String userId,
            @RequestParam(defaultValue = "0") int page, @AuthenticationPrincipal PlatformPrincipal principal) {
        actor(principal);
        return ok("response.success.read", handovers.impact(userId, Math.max(0, page)));
    }

    @GetMapping("/users/{userId}/handover")
    public ApiResponse<PageResponse<HandoverResource>> handoverResources(@PathVariable String userId,
            @RequestParam(defaultValue = "0") int page, @AuthenticationPrincipal PlatformPrincipal principal) {
        actor(principal);
        return ok("response.success.read", handovers.resources(userId, Math.max(0, page)));
    }

    @PostMapping("/users/{userId}/handover")
    public ApiResponse<List<HandoverResult>> submitHandover(@PathVariable String userId, @Valid @RequestBody HandoverBatch batch,
            @AuthenticationPrincipal PlatformPrincipal principal, Locale locale) {
        return ok("response.success.created", handovers.submit(userId, actor(principal), batch, locale));
    }

    private String actor(PlatformPrincipal principal) {
        if (principal == null || principal.tokenCapabilities() != null) {
            throw new DomainForbiddenException("error.auth.required");
        }
        return principal.userId();
    }
}

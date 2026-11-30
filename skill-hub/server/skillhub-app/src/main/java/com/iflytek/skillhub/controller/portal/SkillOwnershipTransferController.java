package com.iflytek.skillhub.controller.portal;

import com.iflytek.skillhub.auth.rbac.PlatformPrincipal;
import com.iflytek.skillhub.controller.BaseApiController;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.domain.skill.SkillOwnershipTransferService;
import com.iflytek.skillhub.domain.skill.SkillOwnershipTransferService.SkillTransferCandidateSearch;
import com.iflytek.skillhub.domain.skill.SkillOwnershipTransferService.Decision;
import com.iflytek.skillhub.domain.skill.SkillOwnershipTransferService.SkillTransferEntry;
import com.iflytek.skillhub.dto.ApiResponse;
import com.iflytek.skillhub.dto.ApiResponseFactory;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me/skill-transfers")
public class SkillOwnershipTransferController extends BaseApiController {
    private final SkillOwnershipTransferService transfers;

    public SkillOwnershipTransferController(SkillOwnershipTransferService transfers, ApiResponseFactory responses) {
        super(responses);
        this.transfers = transfers;
    }

    public record SubmitSkillTransferRequest(@NotBlank @Size(max = 128) String currentOwner,
                                @NotBlank @Size(max = 128) String recipient,
                                @Size(max = 500) String reason) {}
    public record DecideSkillTransferRequest(@NotNull Decision decision) {}

    @GetMapping("/skills/{skillId}/candidates")
    public ApiResponse<SkillTransferCandidateSearch> candidates(@PathVariable long skillId, @RequestParam String q,
                                                   @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.read", transfers.candidates(skillId, actor(principal), q.substring(0, Math.min(q.length(), 128))));
    }

    @PostMapping("/skills/{skillId}")
    public ApiResponse<SkillTransferEntry> start(@PathVariable long skillId, @Valid @RequestBody SubmitSkillTransferRequest request,
                                    @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.created", transfers.submit(skillId, actor(principal), request.currentOwner(),
                request.recipient(), request.reason()));
    }

    @GetMapping
    public ApiResponse<List<SkillTransferEntry>> list(@RequestParam(defaultValue = "0") int page,
            @RequestParam(required = false) SkillOwnershipTransferService.View view,
            @RequestParam(required = false) SkillOwnershipTransferService.Filter status,
            @RequestParam(defaultValue = "") String q, @RequestParam(defaultValue = "") String namespace,
            @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.read", transfers.list(actor(principal), Math.max(0, Math.min(page, Integer.MAX_VALUE / 20)),
                view, status, q.substring(0, Math.min(q.length(), 200)).strip(), namespace));
    }

    @GetMapping("/{id}")
    public ApiResponse<SkillTransferEntry> get(@PathVariable long id,
            @RequestParam(required = false) SkillOwnershipTransferService.View view,
            @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.read", transfers.get(id, actor(principal), view));
    }

    @PostMapping("/{id}/decision")
    public ApiResponse<SkillTransferEntry> decision(@PathVariable long id, @Valid @RequestBody DecideSkillTransferRequest request,
                                       @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.updated", transfers.decide(id, actor(principal), request.decision()));
    }

    private String actor(PlatformPrincipal principal) {
        if (principal == null || principal.tokenCapabilities() != null) {
            throw new DomainForbiddenException("error.auth.required");
        }
        return principal.userId();
    }
}

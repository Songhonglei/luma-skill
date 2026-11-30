package com.iflytek.skillhub.controller.portal;

import com.iflytek.skillhub.auth.rbac.PlatformPrincipal;
import com.iflytek.skillhub.controller.BaseApiController;
import com.iflytek.skillhub.domain.registry.RegistryJoinService;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.dto.ApiResponse;
import com.iflytek.skillhub.dto.ApiResponseFactory;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class RegistryJoinController extends BaseApiController {
    private final RegistryJoinService joins;

    public RegistryJoinController(RegistryJoinService joins, ApiResponseFactory responses) {
        super(responses);
        this.joins = joins;
    }

    @PostMapping("/api/v1/namespaces/{slug}/join-requests")
    public ApiResponse<String> submit(@PathVariable String slug, @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.created", joins.submit(slug, actor(principal)));
    }

    @GetMapping("/api/v1/namespaces/{slug}/join-requests")
    public ApiResponse<List<RegistryJoinService.Entry>> pending(@PathVariable String slug,
                                                               @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.read", joins.pending(slug, actor(principal)));
    }

    @PostMapping("/api/v1/namespaces/{slug}/join-requests/{id}/decision")
    public ApiResponse<Boolean> decide(@PathVariable String slug, @PathVariable long id, @RequestParam boolean approve,
                                       @AuthenticationPrincipal PlatformPrincipal principal) {
        joins.decide(slug, id, approve, actor(principal));
        return ok("response.success.updated", true);
    }

    @GetMapping("/api/v1/me/registry-join-requests")
    public ApiResponse<List<RegistryJoinService.Entry>> mine(@AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.read", joins.mine(actor(principal)));
    }

    @DeleteMapping("/api/v1/me/registry-join-requests/{id}")
    public ApiResponse<Boolean> withdraw(@PathVariable long id, @AuthenticationPrincipal PlatformPrincipal principal) {
        joins.withdraw(id, actor(principal));
        return ok("response.success.updated", true);
    }

    private String actor(PlatformPrincipal principal) {
        if (principal == null || principal.tokenCapabilities() != null) {
            throw new DomainForbiddenException("error.auth.required");
        }
        return principal.userId();
    }
}

package com.iflytek.skillhub.controller.admin;

import com.iflytek.skillhub.auth.rbac.PlatformPrincipal;
import com.iflytek.skillhub.controller.BaseApiController;
import com.iflytek.skillhub.domain.registry.RegistryMode;
import com.iflytek.skillhub.dto.ApiResponse;
import com.iflytek.skillhub.dto.ApiResponseFactory;
import com.iflytek.skillhub.service.AuditRequestContext;
import com.iflytek.skillhub.service.RegistryModeAppService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class RegistryModeController extends BaseApiController {
    public record ChangeRequest(@NotNull RegistryMode target, @NotNull RegistryModeAppService.SpaceContent spaceContent,
                                @NotBlank String fingerprint) {}

    private final RegistryModeAppService settings;

    public RegistryModeController(RegistryModeAppService settings, ApiResponseFactory responseFactory) {
        super(responseFactory);
        this.settings = settings;
    }

    @GetMapping("/api/v1/registry-mode")
    public ApiResponse<RegistryModeAppService.State> state() {
        return ok("response.success.read", settings.state());
    }

    @GetMapping("/api/v1/me/skill-contributions")
    public ApiResponse<java.util.List<RegistryModeAppService.Contribution>> contributions(
            @AuthenticationPrincipal PlatformPrincipal principal) {
        if (principal == null || principal.tokenCapabilities() != null) {
            throw new com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException("error.auth.required");
        }
        return ok("response.success.read", settings.contributions(principal.userId()));
    }

    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @GetMapping("/api/v1/admin/system-config/registry-mode/health")
    public ApiResponse<RegistryModeAppService.QueueHealth> health() {
        return ok("response.success.read", settings.queueHealth());
    }

    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @GetMapping("/api/v1/admin/system-config/registry-mode/preview")
    public ApiResponse<RegistryModeAppService.Preview> preview(@RequestParam RegistryMode target) {
        return ok("response.success.read", settings.preview(target));
    }

    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PutMapping("/api/v1/admin/system-config/registry-mode")
    public ApiResponse<RegistryModeAppService.State> change(@Valid @RequestBody ChangeRequest request,
            @AuthenticationPrincipal PlatformPrincipal principal, HttpServletRequest httpRequest) {
        return ok("response.success.updated", settings.change(request.target(), request.spaceContent(),
                request.fingerprint(), principal.userId(), AuditRequestContext.from(httpRequest)));
    }
}

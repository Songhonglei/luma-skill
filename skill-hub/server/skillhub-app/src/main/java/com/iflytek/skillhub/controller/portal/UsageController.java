package com.iflytek.skillhub.controller.portal;

import com.iflytek.skillhub.auth.rbac.PlatformPrincipal;
import com.iflytek.skillhub.controller.BaseApiController;
import com.iflytek.skillhub.dto.*;
import com.iflytek.skillhub.dto.UsageData.*;
import com.iflytek.skillhub.ratelimit.RateLimit;
import com.iflytek.skillhub.repository.UsageRepository;
import com.iflytek.skillhub.service.UsageCollector;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@PreAuthorize("isAuthenticated()")
public class UsageController extends BaseApiController {
    private final UsageRepository reports;
    private final UsageCollector collector;
    public UsageController(UsageRepository reports, UsageCollector collector,ApiResponseFactory responses) {
        super(responses);
        this.reports=reports;
        this.collector=collector;
    }

    @GetMapping("/api/web/usage")
    public ApiResponse<UsageReport> usageReport(@RequestAttribute("userId") String user,
            @RequestParam(defaultValue="mine") String scope,@RequestParam(defaultValue="0") long skill,
            @RequestParam(defaultValue="30") int days) {
        return ok("response.success",reports.report(user,scope,skill,days));
    }

    @GetMapping("/api/web/usage/search")
    @PreAuthorize("hasAnyRole('SKILL_ADMIN','SUPER_ADMIN')")
    public ApiResponse<SearchReport> searchReport(@RequestAttribute("userId") String user,
            @RequestParam(defaultValue="30") int days) {
        return ok("response.success",reports.search(user,days));
    }

    @PutMapping("/api/web/usage/search/terms")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public ApiResponse<Void> setSearchTerms(@RequestAttribute("userId") String user,
                                            @RequestBody @Valid KeywordSetting input) {
        reports.setTerms(user,input.enabled());
        return ok("response.success.updated",null);
    }

    @PostMapping("/api/cli/v1/install-receipts")
    @RateLimit(category="receipts",authenticated=90,anonymous=0)
    public ApiResponse<Void> installationReceipt(@AuthenticationPrincipal PlatformPrincipal principal,
                                                 @RequestBody @Valid InstallReceipt receipt) {
        collector.install(receipt,principal.userId());
        return ok("response.success",null);
    }
}

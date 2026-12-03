package com.iflytek.skillhub.controller.admin;

import com.iflytek.skillhub.controller.BaseApiController;
import com.iflytek.skillhub.dto.AdminAlertResponse;
import com.iflytek.skillhub.dto.ApiResponse;
import com.iflytek.skillhub.dto.ApiResponseFactory;
import com.iflytek.skillhub.dto.PageResponse;
import com.iflytek.skillhub.repository.AdminAlertQueryRepository;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class AdminAlertController extends BaseApiController {
    private final AdminAlertQueryRepository alerts;

    public AdminAlertController(AdminAlertQueryRepository alerts, ApiResponseFactory responses) {
        super(responses);
        this.alerts = alerts;
    }

    @GetMapping("/api/v1/admin/alerts")
    public ApiResponse<AdminAlertResponse.AdminAlertSummaryResponse> getAlertSummary() {
        return ok("response.success.read", alerts.summary());
    }

    // Keep the previous read endpoint available to an older Web client during rolling upgrades.
    @GetMapping("/api/v1/admin/system-config/registry-mode/health")
    public ApiResponse<AdminAlertResponse.AdminAlertSummaryResponse> health() {
        return getAlertSummary();
    }

    @GetMapping("/api/v1/admin/alerts/{category}")
    public ApiResponse<PageResponse<AdminAlertResponse>> listAlerts(
            @PathVariable AdminAlertResponse.Category category,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ok("response.success.read", alerts.list(category, Math.max(0, page), Math.clamp(size, 1, 100)));
    }
}

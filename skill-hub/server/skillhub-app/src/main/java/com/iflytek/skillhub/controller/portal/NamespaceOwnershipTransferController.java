package com.iflytek.skillhub.controller.portal;

import com.iflytek.skillhub.auth.rbac.PlatformPrincipal;
import com.iflytek.skillhub.controller.BaseApiController;
import com.iflytek.skillhub.domain.namespace.NamespaceOwnershipTransferService;
import com.iflytek.skillhub.domain.namespace.NamespaceOwnershipTransferService.Decision;
import com.iflytek.skillhub.domain.namespace.NamespaceOwnershipTransferService.Filter;
import com.iflytek.skillhub.domain.namespace.NamespaceOwnershipTransferService.NamespaceTransferEntry;
import com.iflytek.skillhub.domain.namespace.NamespaceOwnershipTransferService.View;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.dto.ApiResponse;
import com.iflytek.skillhub.dto.ApiResponseFactory;
import com.iflytek.skillhub.dto.TransferOwnershipRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping({"/api/v1", "/api/web"})
public class NamespaceOwnershipTransferController extends BaseApiController {
    private final NamespaceOwnershipTransferService transfers;

    public NamespaceOwnershipTransferController(NamespaceOwnershipTransferService transfers, ApiResponseFactory responses) {
        super(responses);
        this.transfers = transfers;
    }

    public record DecideNamespaceTransferRequest(@NotNull Decision decision) {}

    @PostMapping("/namespaces/{slug}/transfer-ownership")
    public ApiResponse<NamespaceTransferEntry> transferOwnership(@PathVariable String slug,
            @Valid @RequestBody TransferOwnershipRequest request, @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.created", transfers.submit(slug, actor(principal), request.newOwnerId()));
    }

    @GetMapping("/me/namespace-transfers")
    public ApiResponse<List<NamespaceTransferEntry>> listNamespaceTransfers(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "INCOMING") View view, @RequestParam(defaultValue = "ALL") Filter status,
            @RequestParam(defaultValue = "") String q, @RequestParam(defaultValue = "") String namespace,
            @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.read", transfers.list(actor(principal), view, status,
                Math.min(Integer.MAX_VALUE / 20, Math.max(0, page)) * 20, q.substring(0, Math.min(q.length(), 200)).strip(),
                namespace));
    }

    @GetMapping("/me/namespace-transfers/{id}")
    public ApiResponse<NamespaceTransferEntry> getNamespaceTransfer(@PathVariable long id,
            @RequestParam(defaultValue = "INCOMING") View view, @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.read", transfers.get(id, actor(principal), view));
    }

    @PostMapping("/me/namespace-transfers/{id}/decision")
    public ApiResponse<NamespaceTransferEntry> decideNamespaceTransfer(@PathVariable long id,
            @Valid @RequestBody DecideNamespaceTransferRequest request, @AuthenticationPrincipal PlatformPrincipal principal) {
        return ok("response.success.updated", transfers.decide(id, actor(principal), request.decision()));
    }

    private String actor(PlatformPrincipal principal) {
        if (principal == null || principal.tokenCapabilities() != null) {
            throw new DomainForbiddenException("error.auth.required");
        }
        return principal.userId();
    }
}

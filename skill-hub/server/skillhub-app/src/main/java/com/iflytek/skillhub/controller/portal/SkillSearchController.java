package com.iflytek.skillhub.controller.portal;

import com.iflytek.skillhub.controller.BaseApiController;
import com.iflytek.skillhub.controller.support.IncludeOptions;
import com.iflytek.skillhub.domain.namespace.NamespaceRole;
import com.iflytek.skillhub.dto.ApiResponse;
import com.iflytek.skillhub.dto.ApiResponseFactory;
import com.iflytek.skillhub.dto.SkillLabelDto;
import com.iflytek.skillhub.dto.SkillSummaryResponse;
import com.iflytek.skillhub.ratelimit.RateLimit;
import com.iflytek.skillhub.search.SkillSearchSource;
import com.iflytek.skillhub.domain.shared.exception.DomainBadRequestException;
import com.iflytek.skillhub.service.SkillLabelProjectionService;
import com.iflytek.skillhub.service.SkillSearchAppService;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Schema;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Portal search endpoint that adapts HTTP query parameters to the search
 * application service and visibility scope.
 */
@RestController
@RequestMapping({"/api/web/skills"})
public class SkillSearchController extends BaseApiController {
    private static final Pattern NON_NEGATIVE_INTEGER = Pattern.compile("\\d+");
    private static final String DEFAULT_SORT = "newest";
    private static final int DEFAULT_PAGE = 0;
    private static final int DEFAULT_SIZE = 20;

    private final SkillSearchAppService skillSearchAppService;
    private final com.iflytek.skillhub.service.UsageCollector usage;
    private final SkillLabelProjectionService skillLabelProjectionService;

    public SkillSearchController(SkillSearchAppService skillSearchAppService,
                                 SkillLabelProjectionService skillLabelProjectionService,
                                 ApiResponseFactory responseFactory,
                                 com.iflytek.skillhub.service.UsageCollector usage) {
        super(responseFactory);
        this.usage=usage;
        this.skillSearchAppService = skillSearchAppService;
        this.skillLabelProjectionService = skillLabelProjectionService;
    }

    @GetMapping
    @RateLimit(category = "search", authenticated = 60, anonymous = 20)
    public ApiResponse<SkillSearchAppService.SearchResponse> search(
            @RequestHeader(value="X-Search-Intent",required=false) String intent,
            @RequestParam(required = false) String q,
            @Parameter(description = "Web discovery. Omit for legacy search.",
                    schema = @Schema(allowableValues = {"auto", "keyword"}))
            @RequestParam(required = false) String mode,
            @RequestParam(required = false) String namespace,
            @Parameter(description = "Skill origin; omitted means all sources",
                    schema = @Schema(allowableValues = {"all", "platform", "github"}, defaultValue = "all"))
            @RequestParam(required = false) String source,
            @RequestParam(name = "label", required = false) java.util.List<String> labels,
            @Parameter(description = "Optional response expansions. Supported value: labels")
            @RequestParam(name = "include", required = false) List<String> include,
            @Parameter(schema = @Schema(defaultValue = DEFAULT_SORT))
            @RequestParam(required = false) String sort,
            @Parameter(schema = @Schema(type = "integer", defaultValue = "0", minimum = "0"))
            @RequestParam(required = false) String page,
            @Parameter(schema = @Schema(type = "integer", defaultValue = "20", minimum = "1"))
            @RequestParam(required = false) String size,
            @RequestAttribute(value = "userId", required = false) String userId,
            @RequestAttribute(value = "userNsRoles", required = false) Map<Long, NamespaceRole> userNsRoles) {

        boolean includeLabels = IncludeOptions.includesLabels(include);
        SkillSearchAppService.SearchResponse response;
        if (mode != null) {
            if (!("auto".equals(mode) || "keyword".equals(mode)) || (q != null && q.length() > 240)) {
                throw new DomainBadRequestException("error.search.discovery.invalid");
            }
            String order = (sort == null || sort.isBlank()) && q != null && !q.isBlank() ? "relevance" : normalizeSort(sort);
            response = skillSearchAppService.discover(q, namespace, order, parseNonNegativeInt(page, DEFAULT_PAGE),
                    Math.min(100, parsePositiveInt(size, DEFAULT_SIZE)), labels, userId, userNsRoles,
                    parseSource(source), "auto".equals(mode));
        } else {
            response = skillSearchAppService.search(q, namespace, normalizeSort(sort),
                    parseNonNegativeInt(page, DEFAULT_PAGE), parsePositiveInt(size, DEFAULT_SIZE),
                    labels, userId, userNsRoles, parseSource(source));
        }

        if (intent != null && response != null && response.page()==0 && response.discovery()!=null) {
            usage.search(intent,q,response.discovery().mode(),response.total()==0);
        }
        return ok("response.success.read", includeLabels ? withLabels(response) : response);
    }

    private SkillSearchAppService.SearchResponse withLabels(SkillSearchAppService.SearchResponse response) {
        Map<Long, List<SkillLabelDto>> labelsBySkillId = skillLabelProjectionService.labelsBySkillIds(
                response.items().stream().map(SkillSummaryResponse::id).toList());

        List<SkillSummaryResponse> items = response.items().stream()
                .map(item -> item.withLabels(labelsBySkillId.getOrDefault(item.id(), List.of())))
                .toList();

        return new SkillSearchAppService.SearchResponse(items, response.total(), response.page(), response.size(), response.discovery());
    }

    private SkillSearchSource parseSource(String source) {
        if (source == null) {
            return SkillSearchSource.ALL;
        }
        return switch (source) {
            case "all" -> SkillSearchSource.ALL;
            case "platform" -> SkillSearchSource.PLATFORM;
            case "github" -> SkillSearchSource.GITHUB;
            default -> throw new DomainBadRequestException("error.search.source.invalid");
        };
    }

    private String normalizeSort(String sort) {
        if (sort == null || sort.isBlank()) {
            return DEFAULT_SORT;
        }
        return sort.trim();
    }

    private int parseNonNegativeInt(String rawValue, int defaultValue) {
        if (rawValue == null || rawValue.isBlank()) {
            return defaultValue;
        }
        String normalized = rawValue.trim();
        if (!NON_NEGATIVE_INTEGER.matcher(normalized).matches()) {
            return defaultValue;
        }
        try {
            return Integer.parseInt(normalized);
        } catch (NumberFormatException ex) {
            return defaultValue;
        }
    }

    private int parsePositiveInt(String rawValue, int defaultValue) {
        int parsed = parseNonNegativeInt(rawValue, defaultValue);
        return parsed > 0 ? parsed : defaultValue;
    }
}

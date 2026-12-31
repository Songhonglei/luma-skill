package com.iflytek.skillhub.controller.portal;

import com.iflytek.skillhub.controller.BaseApiController;
import com.iflytek.skillhub.dto.*;
import com.iflytek.skillhub.dto.FeedbackData.*;
import com.iflytek.skillhub.service.FeedbackService;
import com.iflytek.skillhub.ratelimit.RateLimit;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.access.prepost.PreAuthorize;

@RestController
@RequestMapping("/api/web/feedback")
@PreAuthorize("isAuthenticated()")
public class FeedbackController extends BaseApiController {
    private final FeedbackService service;
    public FeedbackController(FeedbackService service, ApiResponseFactory responses) {
        super(responses);
        this.service=service;
    }

    @GetMapping
    public ApiResponse<PageResponse<FeedbackRow>> feedbackList(
            @RequestAttribute("userId") String user, @RequestParam String scope,
            @RequestParam(required=false) Long skill, @RequestParam(required=false) Long version,
            @RequestParam(defaultValue="ALL") String status, @RequestParam(defaultValue="0") int page,
            @RequestParam(defaultValue="10") int size) {
        return ok("response.success",service.list(user,scope,skill,version,status,page,size));
    }

    @GetMapping("/pending-count")
    public ApiResponse<Long> pendingFeedback(@RequestAttribute("userId") String user) {
        return ok("response.success",service.pending(user));
    }

    @GetMapping("/{id}")
    public ApiResponse<FeedbackThread> feedbackThread(@PathVariable long id,@RequestAttribute("userId") String user) {
        return ok("response.success",service.thread(id,user));
    }

    @PostMapping
    @RateLimit(category="feedback",authenticated=15,anonymous=0)
    public ApiResponse<Long> createFeedback(@RequestAttribute("userId") String user,@RequestBody @Valid CreateFeedback body) {
        return ok("response.success.created",service.create(body,user));
    }

    @PostMapping("/{id}")
    @RateLimit(category="feedback",authenticated=30,anonymous=0)
    public ApiResponse<Void> updateFeedback(@PathVariable long id,@RequestAttribute("userId") String user,
                                             @RequestBody @Valid ChangeFeedback body) {
        service.change(id,body,user);
        return ok("response.success.updated",null);
    }
}

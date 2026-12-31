package com.iflytek.skillhub.dto.cli;

import io.swagger.v3.oas.annotations.media.Schema;

public record CliResolveResponse(
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
        String namespace,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
        String slug,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
        String version,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
        Long versionId,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
        String fingerprint,
        @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
        String downloadUrl,
        @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        String changelog
) {
    public CliResolveResponse(String namespace, String slug, String version, Long versionId,
                              String fingerprint, String downloadUrl) {
        this(namespace, slug, version, versionId, fingerprint, downloadUrl, null);
    }
}

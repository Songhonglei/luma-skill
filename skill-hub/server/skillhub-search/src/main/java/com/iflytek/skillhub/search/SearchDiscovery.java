package com.iflytek.skillhub.search;

import java.util.List;

/** Evidence is scoped to the returned page. No index IDs or model scores leave the server. */
public record SearchDiscovery(String mode, String provider, List<String> terms, List<Long> semanticSkillIds,
                              List<Declaration> declarations) {
    public record Declaration(long skillId, long versionId, String example, String compatibility) {}
}

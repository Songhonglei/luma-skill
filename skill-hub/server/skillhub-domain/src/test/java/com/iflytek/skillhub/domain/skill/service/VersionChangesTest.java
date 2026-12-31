package com.iflytek.skillhub.domain.skill.service;

import com.iflytek.skillhub.domain.skill.*;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class VersionChangesTest {
    private SkillFile file(String path, String hash) {
        return new SkillFile(1L, path, 1L, "text/plain", hash, path);
    }

    @Test
    void notesAndFileChangesBelongToTheNewVersion() {
        var original = List.of(file(".old", "a"), file("SKILL.md", "b"), file("keep", "c"));
        var changed = List.of(file("new", "a"), file("SKILL.md", "d"), file("keep", "c"));
        var next = new SkillVersion(1L, "1.1.0", "author");
        next.setChangelog(VersionChanges.files("1.0.0", original, changed));
        VersionChanges.annotate(next, " Update config ");
        assertThat(next.getChangelog()).isEqualTo("Update config\n\nv1.0.0 →\n- .old\n~ SKILL.md\n+ new");
        assertThat(VersionChanges.files("1.1.0", changed, changed)).isNull();
        assertThatThrownBy(() -> VersionChanges.annotate(next, "a".repeat(2001)))
                .hasMessageContaining("error.skill.publish.changelog");
        next.setRequestedVisibility(SkillVisibility.PRIVATE);
        next.setStatus(SkillVersionStatus.PUBLISHED);
        assertThat(VersionChanges.comparable(next, SkillVisibility.PUBLIC)).isFalse();
        assertThat(VersionChanges.comparable(next, SkillVisibility.PRIVATE)).isTrue();
        next.setStatus(SkillVersionStatus.PENDING_REVIEW);
        assertThat(VersionChanges.comparable(next, SkillVisibility.PRIVATE)).isFalse();
    }
}

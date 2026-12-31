package com.iflytek.skillhub.domain.skill.service;

import com.iflytek.skillhub.domain.shared.exception.DomainBadRequestException;
import com.iflytek.skillhub.domain.skill.SkillFile;
import com.iflytek.skillhub.domain.skill.SkillVersion;
import com.iflytek.skillhub.domain.skill.SkillVersionStatus;
import com.iflytek.skillhub.domain.skill.SkillVisibility;
import java.util.List;
import java.util.Objects;
import java.util.TreeMap;

/** Immutable release notes on the submitted version, independent of the eventual review time. */
public final class VersionChanges {
    private VersionChanges() {}

    static boolean comparable(SkillVersion previous, SkillVisibility visibility) {
        return previous.getStatus() == SkillVersionStatus.PUBLISHED
                && previous.getRestrictedToNamespaceId() == null
                && previous.getRequestedVisibility() == visibility;
    }

    static String files(String base, List<SkillFile> previous, List<SkillFile> current) {
        var old = new TreeMap<String, String>();
        var changes = new TreeMap<String, String>();
        for (SkillFile file : previous) old.put(file.getFilePath(), file.getSha256());
        for (SkillFile file : current) {
            String path = file.getFilePath();
            if (!old.containsKey(path)) changes.put(path, "+");
            else if (!Objects.equals(old.get(path), file.getSha256())) changes.put(path, "~");
            old.remove(path);
        }
        old.keySet().forEach(path -> changes.put(path, "-"));
        if (changes.isEmpty()) return null;
        var result = new StringBuilder("v").append(base).append(" →");
        changes.forEach((path, action) -> result.append('\n').append(action).append(' ')
                .append(path.replace('\n', ' ').replace('\r', ' ')));
        return result.toString();
    }

    public static void annotate(SkillVersion version, String note) {
        if (note == null || note.isBlank()) return;
        if (note.length() > 2000 || note.indexOf('\0') >= 0) {
            throw new DomainBadRequestException("error.skill.publish.changelog");
        }
        String diff = version.getChangelog();
        version.setChangelog(note.strip() + (diff == null ? "" : "\n\n" + diff));
    }
}

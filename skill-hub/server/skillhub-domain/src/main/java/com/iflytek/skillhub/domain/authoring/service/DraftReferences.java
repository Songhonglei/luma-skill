package com.iflytek.skillhub.domain.authoring.service;

import com.iflytek.skillhub.domain.authoring.validation.FindingDraft;
import com.iflytek.skillhub.domain.authoring.validation.FindingSeverity;
import com.iflytek.skillhub.domain.authoring.validation.ValidationLayer;
import com.iflytek.skillhub.domain.skill.validation.PackageEntry;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Pattern;

/** Resolve Markdown links against the package manifest only. Never read the host or fetch URLs. */
final class DraftReferences {
    private static final Pattern LINK = Pattern.compile("\\[[^\\[\\]\\n]{0,512}\\]\\(\\s*(?:<([^>\\n]{1,512})>|([^\\s()]{1,512}))(?:\\s+\"[^\"]*\")?\\s*\\)");
    private static final Pattern SCHEME = Pattern.compile("^[a-zA-Z][a-zA-Z0-9+.\\-]*:");
    private static final Pattern LINE = Pattern.compile("line (\\d+)");
    private DraftReferences() {}

    static String frontmatterLine(FindingDraft finding, String text) {
        var yaml = LINE.matcher(finding.message());
        if (yaml.find()) return Integer.toString(1 + Integer.parseInt(yaml.group(1)));
        if (finding.ruleCode().equals("FRONTMATTER_MISSING_START")) return "1";
        if (finding.message().contains("version")) {
            String[] lines = text.split("\n");
            for (int i = 0; i < lines.length; i++) {
                if (lines[i].stripLeading().startsWith("version:")) return Integer.toString(i + 1);
            }
        }
        return "2";
    }

    static List<FindingDraft> check(List<PackageEntry> entries, Set<String> paths) {
        List<FindingDraft> problems = new ArrayList<>();
        for (PackageEntry entry : entries) {
            if (!entry.path().toLowerCase(Locale.ROOT).endsWith(".md") || !paths.contains(entry.path())) continue;
            var lines = new String(entry.content(), StandardCharsets.UTF_8).lines().iterator();
            int number = 0;
            String fence = null;
            while (lines.hasNext()) {
                String line = lines.next();
                number++;
                String start = line.stripLeading();
                if (fence != null) {
                    if (start.startsWith(fence)) fence = null;
                    continue;
                }
                if (start.startsWith("~~~") || start.startsWith("```")) {
                    fence = start.substring(0, 3);
                    continue;
                }
                if (!line.contains("](")) continue;
                var matcher = LINK.matcher(line.replaceAll("`[^`]*`", ""));
                while (matcher.find()) {
                    String ref = matcher.group(1) == null ? matcher.group(2) : matcher.group(1);
                    if (ref.startsWith("/") || SCHEME.matcher(ref).find()) continue;
                    String target = ref.split("[?#]", 2)[0];
                    if (target.isBlank() || target.endsWith("/")) continue;
                    try {
                        String decoded = URLDecoder.decode(target.replace("+", "%2B"), StandardCharsets.UTF_8);
                        String resolved = Path.of(entry.path()).resolveSibling(decoded).normalize().toString().replace('\\', '/');
                        if (paths.contains(resolved)) continue;
                    } catch (IllegalArgumentException invalid) {
                        // Treat malformed encoding and invalid paths as unresolved local references.
                    }
                    problems.add(new FindingDraft(ValidationLayer.STRUCTURE, "REFERENCE_MISSING", FindingSeverity.ERROR,
                            entry.path(), Integer.toString(number), target, null));
                    if (problems.size() == 100) return problems;
                }
            }
        }
        return problems;
    }
}

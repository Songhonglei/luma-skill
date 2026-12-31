package com.iflytek.skillhub.search.postgres;

import com.iflytek.skillhub.search.*;
import java.util.*;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

/** One authorization predicate for exact, lexical, semantic and count queries. */
@Component
final class PostgresDiscovery {
    static final String ELIGIBLE = """
            FROM skill_search_document d
            JOIN skill s ON s.id = d.skill_id AND s.namespace_id = d.namespace_id
            JOIN namespace n ON n.id = s.namespace_id
            JOIN skill_version latest ON latest.id = s.latest_version_id AND latest.skill_id = s.id
            WHERE s.status = 'ACTIVE' AND NOT s.hidden AND d.status = 'ACTIVE'
              AND n.status <> 'ARCHIVED'
              AND (n.type = 'GLOBAL' OR NOT EXISTS (
                    SELECT 1 FROM registry_operating_mode WHERE mode IN ('AGILE','STANDARD')))
              AND latest.status = 'PUBLISHED' AND latest.download_ready AND latest.yanked_at IS NULL
              AND latest.restricted_to_namespace_id IS NULL
            """;
    private final NamedParameterJdbcTemplate db;
    private final DiscoveryTerms terms;
    private final Optional<LocalSemanticIndex> index;

    PostgresDiscovery(NamedParameterJdbcTemplate db, DiscoveryTerms terms, Optional<LocalSemanticIndex> index) {
        this.db = db;
        this.terms = terms;
        this.index = index;
    }

    SearchResult search(SearchQuery query, boolean automatic) {
        String input = query.keyword() == null ? "" : query.keyword().strip().toLowerCase(Locale.ROOT);
        Map<String, Object> args = new HashMap<>();
        String scope = scope(query, args);
        boolean coordinate = input.matches("@[a-z0-9][a-z0-9-]{0,63}/[a-z0-9][a-z0-9._-]{0,99}");
        String exact = coordinate ? "('@' || n.slug || '/' || s.slug) = :input"
                : "(s.slug = :input OR lower(s.display_name) = :input)";
        args.put("input", input);
        DiscoveryTerms.Plan plan = terms.plan(input, automatic);
        List<Long> versions = List.of();
        String mode = "keyword";
        if (automatic && plan.description() && index.isPresent() && !coordinate
                && db.queryForList("SELECT latest.id " + scope + " AND " + exact + " LIMIT 1", args, Long.class).isEmpty()) {
            List<Long> eligible = db.queryForList("SELECT latest.id " + scope
                    + " AND s.visibility = 'PUBLIC' ORDER BY latest.id DESC LIMIT " + LocalSemanticIndex.CAPACITY, args, Long.class);
            if (!eligible.isEmpty()) {
                try {
                    versions = index.get().match(input, eligible);
                    mode = "semantic";
                } catch (Exception unavailable) {
                    if (unavailable instanceof InterruptedException) Thread.currentThread().interrupt();
                    mode = "fallback";
                }
            }
        }
        String vectorMatch = "FALSE";
        String vectorOrder = "";
        if (!versions.isEmpty()) {
            args.put("versions", versions);
            vectorMatch = "(latest.id IN (:versions) AND s.visibility = 'PUBLIC')";
            vectorOrder = "array_position(ARRAY[:versions]::bigint[], latest.id) ASC NULLS LAST, ";
        }
        String rank = "";
        String lexical = "strpos(lower(s.display_name), :input) > 0 OR strpos(s.slug, :input) > 0";
        if (!plan.tsQuery().isBlank()) {
            args.put("terms", plan.tsQuery());
            String vector = input.matches("[a-z]{1,2}") ? "to_tsvector('simple', coalesce(d.title, ''))" : "d.search_vector";
            lexical += " OR " + vector + " @@ to_tsquery('simple', :terms)";
            rank = "ts_rank_cd(" + vector + ", to_tsquery('simple', :terms)) DESC, ";
        }
        if (query.namespaceId() == null && args.containsKey("members")) {
            String name = input.replaceFirst("^@ *", "");
            if (!name.isBlank()) {
                args.put("space", name);
                lexical += " OR (n.id IN (:members) AND (n.slug = :space OR strpos(lower(n.display_name), :space) > 0))";
            }
        }
        String where = scope;
        if (!input.isEmpty()) {
            where += coordinate ? " AND " + exact : " AND (" + lexical + " OR " + vectorMatch + ")";
        }
        String order = switch (query.sortBy()) {
            case "downloads" -> "s.download_count DESC, ";
            case "rating" -> "s.rating_avg DESC, ";
            case "relevance" -> input.isEmpty() ? "" : "CASE WHEN " + exact + " THEN 3 "
                    + "WHEN strpos(lower(s.display_name), :input) = 1 THEN 2 WHEN (" + lexical + ") THEN 1 ELSE 0 END DESC, "
                    + vectorOrder + rank;
            default -> "";
        };
        args.put("limit", query.size());
        args.put("offset", (long) query.page() * query.size());
        List<Long> semanticIds = new ArrayList<>();
        List<SearchDiscovery.Declaration> declarations = new ArrayList<>();
        List<Long> ids = db.query("SELECT s.id, " + vectorMatch + """
                 AS similar, latest.id,
                CASE WHEN jsonb_typeof(latest.parsed_metadata_json #> '{frontmatter,metadata,example}') = 'string'
                     THEN left(latest.parsed_metadata_json #>> '{frontmatter,metadata,example}', 240) END,
                CASE WHEN jsonb_typeof(latest.parsed_metadata_json #> '{frontmatter,compatibility}') = 'string'
                     THEN left(latest.parsed_metadata_json #>> '{frontmatter,compatibility}', 500) END
                """ + where
                + " ORDER BY " + order + "s.updated_at DESC, s.id DESC LIMIT :limit OFFSET :offset", args, (rs, i) -> {
            long id = rs.getLong(1);
            if (rs.getBoolean(2)) semanticIds.add(id);
            String example = rs.getString(4);
            String compatibility = rs.getString(5);
            if (example != null || compatibility != null) {
                declarations.add(new SearchDiscovery.Declaration(id, rs.getLong(3), example, compatibility));
            }
            return id;
        });
        long total = db.queryForObject("SELECT COUNT(*) " + where, args, Long.class);
        return new SearchResult(ids, total, query.page(), query.size(),
                new SearchDiscovery(mode, index.map(LocalSemanticIndex::provider).orElse(null),
                        coordinate ? List.of(input) : plan.evidence(), semanticIds, declarations));
    }

    private static String scope(SearchQuery query, Map<String, Object> args) {
        String sql = ELIGIBLE + " AND (s.visibility = 'PUBLIC'";
        var scope = query.visibilityScope();
        if (scope.userId() != null && !scope.memberNamespaceIds().isEmpty()) {
            args.put("members", scope.memberNamespaceIds());
            sql += " OR (s.visibility = 'NAMESPACE_ONLY' AND s.namespace_id IN (:members))";
        }
        sql += ")";
        if (query.namespaceId() != null) {
            sql += " AND s.namespace_id = :namespace";
            args.put("namespace", query.namespaceId());
        }
        if (query.source() != SkillSearchSource.ALL) {
            sql += " AND s.github_sync_managed = :github";
            args.put("github", query.source() == SkillSearchSource.GITHUB);
        }
        if (query.labelSlugs() != null && !query.labelSlugs().isEmpty()) {
            args.put("labels", query.labelSlugs());
            sql += " AND EXISTS (SELECT 1 FROM skill_label sl JOIN label_definition ld ON ld.id = sl.label_id"
                    + " WHERE sl.skill_id = s.id AND lower(ld.slug) IN (:labels))";
        }
        return sql;
    }
}

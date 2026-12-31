package com.iflytek.skillhub.search.postgres;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Optional, process-local index for a trusted, operator-managed embedding endpoint.
 * No user tokens, unpublished text, scoped skills, or packages enter the model.
 * Cache entries are addressed by immutable version; access is checked again at query time.
 */
@Component
@ConditionalOnProperty(name = "skillhub.search.discovery.enabled", havingValue = "true")
class LocalSemanticIndex {
    private static final Logger LOG = LoggerFactory.getLogger(LocalSemanticIndex.class);
    private static final int BATCH = 16;
    static final int CAPACITY = 10000;
    private final JdbcTemplate jdbc;
    private final String model;
    private final URI endpoint;
    private final double threshold;
    private final Duration timeout;
    private final HttpClient client;
    private final ObjectMapper json = new ObjectMapper();
    private final AtomicBoolean refreshing = new AtomicBoolean();
    private final Semaphore slots = new Semaphore(4);
    private volatile Map<Long, float[]> vectors = Map.of();

    LocalSemanticIndex(JdbcTemplate jdbc,
                       @Value("${skillhub.search.discovery.endpoint}") String endpoint,
                       @Value("${skillhub.search.discovery.model}") String model,
                       @Value("${skillhub.search.discovery.threshold:0.62}") double threshold,
                       @Value("${skillhub.search.discovery.timeout-ms:1500}") int timeoutMs) {
        this.jdbc = jdbc;
        this.endpoint = URI.create(endpoint);
        if (this.endpoint.getHost() == null || !Set.of("http", "https").contains(this.endpoint.getScheme())
                || this.endpoint.getUserInfo() != null || this.endpoint.getQuery() != null
                || this.endpoint.getFragment() != null || model.isBlank() || model.length() > 128
                || !(threshold > 0 && threshold <= 1) || timeoutMs < 100 || timeoutMs > 5000) {
            throw new IllegalArgumentException("Invalid skillhub.search.discovery configuration");
        }
        this.model = model;
        this.threshold = threshold;
        this.timeout = Duration.ofMillis(timeoutMs);
        this.client = HttpClient.newBuilder().connectTimeout(timeout).followRedirects(HttpClient.Redirect.NEVER).build();
    }

    String provider() { return model; }

    @Scheduled(initialDelay = 5000, fixedDelayString = "${skillhub.search.discovery.refresh-ms:60000}")
    void refresh() {
        if (!refreshing.compareAndSet(false, true)) return;
        // Never block Spring's shared scheduler or hold a DB connection while waiting for inference.
        Thread.startVirtualThread(() -> {
            try {
                rebuild();
            } catch (Exception e) {
                LOG.warn("Semantic indexing unavailable ({}). Will retry on next refresh.", e.getClass().getSimpleName());
            } finally {
                refreshing.set(false);
            }
        });
    }

    private void rebuild() throws Exception {
        List<Long> live = jdbc.queryForList("SELECT latest.id " + PostgresDiscovery.ELIGIBLE
                + " AND s.visibility = 'PUBLIC' ORDER BY latest.id DESC LIMIT " + CAPACITY, Long.class);
        Map<Long, float[]> next = new HashMap<>(vectors);
        next.keySet().retainAll(new HashSet<>(live));
        List<Long> missing = live.stream().filter(id -> !next.containsKey(id)).toList();
        for (int start = 0; start < missing.size(); start += BATCH) {
            List<Long> batch = missing.subList(start, Math.min(start + BATCH, missing.size()));
            record Document(long id, String text) {}
            List<Document> docs = jdbc.query("SELECT latest.id, left(coalesce(nullif(concat_ws(' ', nullif(s.display_name, s.slug), s.summary), ''), s.slug), 1200) "
                    + PostgresDiscovery.ELIGIBLE + " AND s.visibility = 'PUBLIC' AND latest.id IN ("
                    + String.join(",", Collections.nCopies(batch.size(), "?")) + ")",
                    (rs, i) -> new Document(rs.getLong(1), rs.getString(2)), batch.toArray());
            if (docs.isEmpty()) continue;
            List<float[]> batchVectors = embed(docs.stream().map(Document::text).toList(), Duration.ofSeconds(15));
            for (int i = 0; i < docs.size(); i++) next.put(docs.get(i).id(), batchVectors.get(i));
            if (start == 0 || start % 512 == 0) vectors = Map.copyOf(next);
        }
        vectors = Map.copyOf(next);
    }

    /** Score only SQL-authorized versions. Return a bounded, deterministically sorted set. */
    List<Long> match(String input, List<Long> eligible) throws Exception {
        Map<Long, float[]> snapshot = vectors;
        if (eligible.isEmpty()) return List.of();
        if (eligible.stream().noneMatch(snapshot::containsKey) || !slots.tryAcquire()) throw new IllegalStateException("Not ready");
        try {
            float[] query = embed(List.of(input), timeout).getFirst();
            record Hit(long id, double score) {}
            List<Hit> hits = new ArrayList<>();
            for (Long id : eligible) {
                float[] doc = snapshot.get(id);
                if (doc == null) continue;
                if (doc.length != query.length) throw new IllegalStateException("Dimension mismatch");
                double score = 0;
                for (int i = 0; i < doc.length; i++) score += doc[i] * query[i];
                if (score >= threshold) hits.add(new Hit(id, score));
            }
            // Keep near neighbours, not a long tail of loosely related skills.
            double best = hits.stream().mapToDouble(Hit::score).max().orElse(0);
            return hits.stream().filter(hit -> hit.score() >= best - 0.05)
                    .sorted(Comparator.comparingDouble(Hit::score).reversed().thenComparingLong(Hit::id))
                    .limit(50).map(Hit::id).toList();
        } finally {
            slots.release();
        }
    }

    private List<float[]> embed(List<String> text, Duration budget) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(endpoint).timeout(budget)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(Map.of("model", model, "input", text))))
                .build();
        var future = client.sendAsync(request, HttpResponse.BodyHandlers.ofByteArray());
        HttpResponse<byte[]> response;
        try {
            response = future.get(budget.toMillis(), TimeUnit.MILLISECONDS);
        } finally {
            future.cancel(true);
        }
        if (response.statusCode() != 200 || response.body().length > 4_000_000) throw new IllegalStateException();
        JsonNode rows = json.readTree(response.body()).path("data");
        if (!rows.isArray() || rows.size() != text.size()) throw new IllegalStateException();
        float[][] result = new float[text.size()][];
        for (JsonNode row : rows) {
            int index = row.path("index").asInt(-1);
            JsonNode embedding = row.path("embedding");
            if (index < 0 || index >= result.length || result[index] != null || !embedding.isArray()
                    || embedding.isEmpty() || embedding.size() > 4096) throw new IllegalStateException();
            float[] values = new float[embedding.size()];
            double norm = 0;
            for (int i = 0; i < values.length; i++) {
                if (!embedding.get(i).isNumber()) throw new IllegalStateException();
                values[i] = embedding.get(i).floatValue();
                norm += (double) values[i] * values[i];
            }
            if (!Double.isFinite(norm) || norm == 0) throw new IllegalStateException();
            double length = Math.sqrt(norm);
            for (int i = 0; i < values.length; i++) values[i] /= length;
            result[index] = values;
        }
        return Arrays.asList(result);
    }

    @PreDestroy
    void close() { client.shutdownNow(); }
}

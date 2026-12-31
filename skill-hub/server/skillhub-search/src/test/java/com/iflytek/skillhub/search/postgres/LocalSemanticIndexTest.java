package com.iflytek.skillhub.search.postgres;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class LocalSemanticIndexTest {
    @Test
    void disabledOrIncompleteConfigurationNeverFallsThroughToAnImplicitProvider() {
        assertThatThrownBy(() -> new LocalSemanticIndex(null, "", "", 0.6, 1000))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new LocalSemanticIndex(null, "https://user@provider/embeddings", "local", 0.6, 1000))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void respectsAuthorizationBeforeRankingAndHandlesInvalidResponses() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        String endpoint = "http://127.0.0.1:" + server.getAddress().getPort() + "/embed";
        var body = new java.util.concurrent.atomic.AtomicReference<>("""
                {"data":[{"index":0,"embedding":[1,0]}]}
                """);
        server.createContext("/embed", exchange -> {
            exchange.getRequestBody().readAllBytes();
            byte[] output = body.get().getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, output.length);
            exchange.getResponseBody().write(output);
            exchange.close();
        });
        server.start();
        var index = new LocalSemanticIndex(mock(JdbcTemplate.class), endpoint, "local", 0.62, 1000);
        try {
            org.springframework.test.util.ReflectionTestUtils.setField(index, "vectors",
                    java.util.Map.of(8L, new float[]{1, 0}, 9L, new float[]{1, 0}, 10L, new float[]{0, 1}));
            assertThat(index.match("other wording", List.of(9L, 10L))).containsExactly(9L);
            assertThat(index.match("other wording", List.of())).isEmpty();
            body.set("{\"data\":[{\"index\":0,\"embedding\":[0,0]}]}");
            assertThatThrownBy(() -> index.match("query", List.of(8L))).isInstanceOf(IllegalStateException.class);
        } finally {
            index.close();
            server.stop(0);
        }
    }
}

package com.iflytek.skillhub.search.postgres;

import com.iflytek.skillhub.domain.skill.SkillVersion;
import com.iflytek.skillhub.domain.skill.SkillVersionStatus;
import com.iflytek.skillhub.search.SearchTextTokenizer;
import java.util.Optional;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import static org.mockito.Mockito.*;

import com.iflytek.skillhub.domain.namespace.Namespace;
import com.iflytek.skillhub.domain.skill.Skill;
import com.iflytek.skillhub.domain.skill.SkillVisibility;
import com.iflytek.skillhub.domain.user.UserAccount;
import com.iflytek.skillhub.infra.jpa.SkillSearchDocumentEntity;
import com.iflytek.skillhub.search.SearchQuery;
import com.iflytek.skillhub.search.SearchVisibilityScope;
import com.iflytek.skillhub.search.SkillSearchSource;
import com.iflytek.skillhub.support.PostgresTestImage;
import jakarta.persistence.EntityManager;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@ActiveProfiles("test")
@Testcontainers
class PostgresDiscoveryTest {
    @Container
    private static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresTestImage.name())
            .withCreateContainerCmdModifier(cmd -> cmd.getHostConfig().withMemory(256L * 1024 * 1024));

    @DynamicPropertySource
    static void postgres(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.jpa.database-platform", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.flyway.enabled", () -> true);
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
    }

    @Autowired private EntityManager em;
    @Autowired private NamedParameterJdbcTemplate db;
    private final LocalSemanticIndex model = mock(LocalSemanticIndex.class);
    private PostgresDiscovery search;
    private Namespace team;
    private Skill publicSkill;
    private Skill memberSkill;

    @BeforeEach
    void setup() {
        search = new PostgresDiscovery(db, new DiscoveryTerms(new SearchTextTokenizer(), ""), Optional.of(model));
        em.createNativeQuery("UPDATE registry_operating_mode SET mode='ADVANCED'").executeUpdate();
        em.persist(new UserAccount("owner-test", "Owner", null, null));
        team = new Namespace("test-team", "A space", "owner-test");
        em.persist(team);
        em.flush();
        publicSkill = fixture("audio", SkillVisibility.PUBLIC, true);
        memberSkill = fixture("internal", SkillVisibility.NAMESPACE_ONLY, true);
        fixture("secret", SkillVisibility.PRIVATE, true);
        fixture("unavailable", SkillVisibility.PUBLIC, false);
        em.flush();
    }

    @Test
    void exactAndKeywordBypassModelAndCheckCurrentScope() throws Exception {
        var member = new SearchVisibilityScope("user", Set.of(team.getId()), Set.of());
        var anon = SearchVisibilityScope.anonymous();
        assertThat(search.search(query("@test-team/audio", anon), true).skillIds()).containsExactly(publicSkill.getId());
        assertThat(search.search(query("speech transcription", anon), true).total()).isOne();
        assertThat(search.search(query("turn recordings into text", anon), false).total()).isZero();
        assertThat(search.search(query("speech", member), false).total()).isEqualTo(2);
        assertThat(search.search(query("speech", anon), false).total()).isOne();
        assertThat(search.search(query("@test-team/internal", member), true).skillIds()).containsExactly(memberSkill.getId());
        assertThat(search.search(query("@test-team/internal", anon), true).total()).isZero();
        verify(model, never()).match(any(), any());
    }

    @Test
    void retrievesBeyondLexicalHitsWithoutBypassingAnyFilter() throws Exception {
        String text = "turn recordings into text";
        var version = publicSkill.getLatestVersionId();
        when(model.match(text, List.of(version))).thenReturn(List.of(version));
        var request = query(text, SearchVisibilityScope.anonymous());
        var result = search.search(request, true);
        assertThat(result.total()).isOne();
        assertThat(result.skillIds()).containsExactly(publicSkill.getId());
        assertThat(result.discovery().semanticSkillIds()).containsExactly(publicSkill.getId());
        assertThat(result.discovery().declarations()).singleElement().satisfies(d -> {
            assertThat(d.example()).isEqualTo("A podcast");
            assertThat(d.compatibility()).isEqualTo("Python");
        });
        assertThat(search.search(new SearchQuery(text, null, request.visibilityScope(), "relevance", 0, 12,
                List.of(), true, SkillSearchSource.GITHUB), true).total()).isZero();
        assertThat(search.search(new SearchQuery(text, null, request.visibilityScope(), "relevance", 0, 12,
                List.of("missing"), true), true).total()).isZero();
        publicSkill.setHidden(true);
        em.flush();
        assertThat(search.search(request, true).total()).isZero();
        verify(model, times(1)).match(any(), any());
    }

    @Test
    void timeoutKeepsLexicalMatchesWithoutRetryOrDoubleCounting() throws Exception {
        var request = query("please find speech", SearchVisibilityScope.anonymous());
        when(model.match(any(), any())).thenThrow(new java.util.concurrent.TimeoutException());
        var result = search.search(request, true);
        assertThat(result.discovery().mode()).isEqualTo("fallback");
        assertThat(result.skillIds()).containsExactly(publicSkill.getId());
        verify(model).match(any(), any());
        var offline = new PostgresDiscovery(db, new DiscoveryTerms(new SearchTextTokenizer(), ""), Optional.empty());
        assertThat(offline.search(request, true).skillIds()).isEqualTo(result.skillIds());
    }

    private SearchQuery query(String q, SearchVisibilityScope scope) {
        return new SearchQuery(q, null, scope, "relevance", 0, 12, List.of(), true);
    }

    private Skill fixture(String slug, SkillVisibility visibility, boolean ready) {
        Skill skill = new Skill(team.getId(), slug, "owner-test", visibility);
        skill.setDisplayName("Speech transcription");
        em.persist(skill);
        em.flush();
        SkillVersion v = new SkillVersion(skill.getId(), "1.0.0", "owner-test");
        v.setStatus(SkillVersionStatus.PUBLISHED);
        v.setDownloadReady(ready);
        v.setParsedMetadataJson("""
                {"frontmatter":{"metadata":{"example":"A podcast"},"compatibility":"Python"}}
                """);
        em.persist(v);
        em.flush();
        skill.setLatestVersionId(v.getId());
        em.persist(new SkillSearchDocumentEntity(skill.getId(), team.getId(), team.getSlug(), "owner-test",
                "Speech transcription", "Speech", "", "speech transcription", null, "PUBLIC", "ACTIVE"));
        return skill;
    }
}

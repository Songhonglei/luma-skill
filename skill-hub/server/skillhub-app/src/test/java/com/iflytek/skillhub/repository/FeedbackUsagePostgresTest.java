package com.iflytek.skillhub.repository;

import com.iflytek.skillhub.domain.skill.SkillVersion;
import com.iflytek.skillhub.domain.skill.SkillVersionStatus;
import static org.mockito.Mockito.*;

import com.iflytek.skillhub.domain.namespace.Namespace;
import com.iflytek.skillhub.domain.skill.Skill;
import com.iflytek.skillhub.domain.skill.SkillVisibility;
import com.iflytek.skillhub.domain.user.UserAccount;
import com.iflytek.skillhub.dto.FeedbackData;
import com.iflytek.skillhub.dto.UsageData;
import com.iflytek.skillhub.auth.rbac.RbacService;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.domain.shared.exception.DomainNotFoundException;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.assertThrows;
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
@org.springframework.context.annotation.Import({UsageRepository.class, FeedbackRepository.class})
class FeedbackUsagePostgresTest {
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

    @Autowired EntityManager em;
    @Autowired UsageRepository reports;
    @Autowired FeedbackRepository feedback;
    @org.springframework.boot.test.mock.mockito.MockBean RbacService roles;
    Skill skill;
    SkillVersion version;
    Namespace ns;

    @BeforeEach
    void setup() {
        em.createNativeQuery("UPDATE registry_operating_mode SET mode='ADVANCED'").executeUpdate();
        for (String name : List.of("creator","reader","successor","staff")) {
            em.persist(new UserAccount(name,name,null,null));
        }
        ns=new Namespace("feedback-team","Team","creator");
        em.persist(ns);
        em.flush();
        skill=new Skill(ns.getId(),"demo","creator", SkillVisibility.PUBLIC);
        em.persist(skill);
        em.flush();
        version=new SkillVersion(skill.getId(),"1.0.0","creator");
        version.setDownloadReady(true);
        version.setStatus(SkillVersionStatus.PUBLISHED);
        em.persist(version);
        em.flush();
        skill.setLatestVersionId(version.getId());
        em.flush();
        when(roles.getUserRoleCodes("creator")).thenReturn(Set.of("USER"));
        when(roles.getUserRoleCodes("reader")).thenReturn(Set.of("USER"));
        when(roles.getUserRoleCodes("staff")).thenReturn(Set.of("SKILL_ADMIN"));
        when(roles.getUserRoleCodes("root")).thenReturn(Set.of("SUPER_ADMIN"));
    }

    @Test
    void feedbackFollowsTheCurrentOwnerAndMembership() {
        var input=new FeedbackData.CreateFeedback(skill.getId(),version.getId(),FeedbackData.Kind.BUG,"problem","body");
        long id=feedback.create(input,"reader");
        assertThat(feedback.list("creator",false,"received",null,null,"ALL",0,5).total()).isOne();
        em.createNativeQuery("UPDATE skill SET owner_id='successor' WHERE id=?1").setParameter(1,skill.getId()).executeUpdate();
        assertThat(feedback.list("creator",false,"received",null,null,"ALL",0,5).total()).isZero();
        assertThat(feedback.access(id,"successor",false,true).row().manager()).isTrue();
        feedback.support(id,"staff",true);
        feedback.support(id,"staff",true);
        assertThat(feedback.access(id,"reader",false,false).row().supporters()).isOne();
        em.createNativeQuery("UPDATE skill SET visibility='NAMESPACE_ONLY' WHERE id=?1").setParameter(1,skill.getId()).executeUpdate();
        assertThrows(DomainNotFoundException.class,()->feedback.access(id,"reader",false,false));
        assertThat(feedback.list("reader",false,"submitted",null,null,"ALL",0,5).total()).isZero();
        assertThrows(DomainNotFoundException.class,()->feedback.create(input,"reader"));
    }

    @Test
    void spaceAdminDoesNotGainSiteSearchAccess() {
        em.createNativeQuery("INSERT INTO namespace_member(namespace_id,user_id,role) VALUES(?1,'reader','ADMIN')")
                .setParameter(1,ns.getId()).executeUpdate();
        var data=reports.report("reader",ns.getId().toString(),0,7);
        assertThat(data.skills()).hasSize(1);
        assertThat(data.skills().getFirst().installs()).isNull();
        assertThrows(DomainForbiddenException.class,()->reports.search("reader",7));
        assertThrows(DomainForbiddenException.class,()->reports.setTerms("reader",true));
        assertThrows(DomainForbiddenException.class,()->reports.setTerms("staff",true));
        assertThat(reports.search("staff",7).termsEnabled()).isFalse();
        reports.setTerms("root",true);
        assertThat(reports.search("staff",7).termsEnabled()).isTrue();
    }

    @Test
    void duplicateReceiptsCountOnceAcrossHourlyRollups() {
        var receipt=new UsageData.InstallReceipt(UUID.randomUUID(),version.getId());
        reports.receipt(receipt,"reader");
        reports.receipt(receipt,"reader");
        assertThat(reports.report("creator","mine",skill.getId(),30).versions().getFirst().installs()).isOne();
        reports.rollup();
        reports.rollup();
        reports.receipt(receipt,"reader");
        assertThat(reports.report("creator","mine",skill.getId(),30).trend().getFirst().installs()).isOne();
        assertThrows(DomainForbiddenException.class,()->reports.report("reader","mine",skill.getId(),30));
    }
}

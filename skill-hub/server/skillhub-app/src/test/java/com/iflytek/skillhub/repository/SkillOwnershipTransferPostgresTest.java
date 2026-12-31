package com.iflytek.skillhub.repository;

import com.iflytek.skillhub.domain.audit.AuditLogService;
import com.iflytek.skillhub.domain.namespace.Namespace;
import com.iflytek.skillhub.domain.namespace.NamespaceMember;
import com.iflytek.skillhub.domain.namespace.NamespaceRole;
import com.iflytek.skillhub.domain.registry.RegistryModePolicy;
import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import com.iflytek.skillhub.domain.shared.exception.DomainNotFoundException;
import com.iflytek.skillhub.domain.skill.Skill;
import com.iflytek.skillhub.domain.skill.SkillOwnershipTransferService;
import com.iflytek.skillhub.domain.skill.SkillVersion;
import com.iflytek.skillhub.domain.skill.SkillVersionStatus;
import com.iflytek.skillhub.domain.skill.SkillVisibility;
import com.iflytek.skillhub.domain.user.UserAccount;
import com.iflytek.skillhub.infra.jpa.*;
import com.iflytek.skillhub.support.PostgresTestImage;
import com.iflytek.skillhub.service.DefaultTeamService;
import com.iflytek.skillhub.domain.event.UserActivatedEvent;
import org.springframework.context.ApplicationEventPublisher;
import java.time.Clock;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static com.iflytek.skillhub.domain.skill.SkillOwnershipTransfer.Status.*;
import static com.iflytek.skillhub.domain.skill.SkillOwnershipTransferService.Decision.*;
import static org.assertj.core.api.Assertions.*;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@ActiveProfiles("test")
@Testcontainers
@Import({DefaultTeamService.class, RegistryModePolicy.class, AuditLogService.class, SkillOwnershipTransferService.class,
        JpaSkillRepositoryAdapter.class, SkillOwnershipTransferPostgresTest.Configuration.class})
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class SkillOwnershipTransferPostgresTest {
    @Container static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresTestImage.name());

    @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.jpa.database-platform", () -> "org.hibernate.dialect.PostgreSQLDialect");
        registry.add("spring.flyway.enabled", () -> true);
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
    }

    @TestConfiguration static class Configuration {
        @Bean Clock clock() { return Clock.systemUTC(); }
    }

    @Autowired DefaultTeamService teams;
    @Autowired ApplicationEventPublisher events;
    @Autowired SkillOwnershipTransferService transfers;
    @Autowired SkillJpaRepository skills;
    @Autowired JpaSkillRepositoryAdapter skillAdapter;
    @Autowired SkillVersionJpaRepository versions;
    @Autowired NamespaceJpaRepository namespaces;
    @Autowired NamespaceMemberJpaRepository members;
    @Autowired UserAccountJpaRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactions;

    @Test
    void disabledOwnerRequiresActiveSuperAdministratorUntilAcceptance() {
        Fixture f = fixture(SkillVisibility.PRIVATE);
        String grant = "INSERT INTO user_role_binding(user_id,role_id) SELECT ?,id FROM role WHERE code='SUPER_ADMIN'";
        jdbc.update(grant, f.leader());
        assertThatThrownBy(() -> transfers.handover(f.skill(), f.leader(), f.owner(), f.recipient(), "Exit"))
                .isInstanceOf(DomainConflictException.class);
        jdbc.update("UPDATE user_account SET status='DISABLED' WHERE id=?", f.owner());
        var offer = transfers.handover(f.skill(), f.leader(), f.owner(), f.recipient(), "Exit");
        assertThat(offer.status()).isEqualTo(AWAITING_RECIPIENT);
        jdbc.update("DELETE FROM user_role_binding WHERE user_id=?", f.leader());
        assertThatThrownBy(() -> transfers.decide(offer.id(), f.recipient(), ACCEPT))
                .isInstanceOf(DomainForbiddenException.class);
        assertThat(skillAdapter.findById(f.skill()).orElseThrow().getOwnerId()).isEqualTo(f.owner());
        jdbc.update(grant, f.leader());
        assertThat(transfers.decide(offer.id(), f.recipient(), ACCEPT).status()).isEqualTo(ACCEPTED);
        assertThat(skillAdapter.findById(f.skill()).orElseThrow().getLatestVersionId()).isEqualTo(f.version());
    }

    @Test
    void defaultTeamChecksThePreviewAndPreservesSeparateGrants() {
        Fixture f = fixture(SkillVisibility.PRIVATE);
        String slug = jdbc.queryForObject("SELECT slug FROM namespace WHERE id=?", String.class, f.space());
        var enabled = teams.apply(slug, DefaultTeamService.Action.ENABLE, teams.preview(slug).fingerprint(), f.leader());
        String added = "added-" + f.owner();
        String late = "late-" + f.owner();
        new TransactionTemplate(transactions).executeWithoutResult(tx -> {
            users.saveAndFlush(new UserAccount(added, added, null, null));
            events.publishEvent(new UserActivatedEvent(added, added, null));
        });
        assertThat(members.findByNamespaceIdAndUserId(f.space(), added).orElseThrow().getRole()).isEqualTo(NamespaceRole.MEMBER);
        users.saveAndFlush(new UserAccount(late, late, null, null));
        assertThatThrownBy(() -> teams.apply(slug, DefaultTeamService.Action.BACKFILL, enabled.fingerprint(), f.leader()))
                .isInstanceOf(DomainConflictException.class);
        teams.apply(slug, DefaultTeamService.Action.BACKFILL, teams.preview(slug).fingerprint(), f.leader());
        var member = members.findByNamespaceIdAndUserId(f.space(), late).orElseThrow();
        member.setRole(NamespaceRole.ADMIN);
        members.saveAndFlush(member);
        teams.apply(slug, DefaultTeamService.Action.DISABLE, teams.preview(slug).fingerprint(), f.leader());
        assertThat(members.findByNamespaceIdAndUserId(f.space(), f.owner())).isPresent();
        assertThat(members.findByNamespaceIdAndUserId(f.space(), added)).isEmpty();
        assertThat(members.findByNamespaceIdAndUserId(f.space(), late).orElseThrow().getRole()).isEqualTo(NamespaceRole.ADMIN);
    }

    @Test
    void ownerTransferRetainsVersionAndOnlyOneConcurrentAcceptanceCommits() throws Exception {
        Fixture fixture = fixture(SkillVisibility.PRIVATE);
        var offer = transfers.submit(fixture.skill(), fixture.owner(), fixture.owner(), fixture.recipient(), null);
        assertThat(offer.status()).isEqualTo(AWAITING_RECIPIENT);
        assertThatThrownBy(() -> transfers.decide(offer.id(), fixture.leader(), ACCEPT))
                .isInstanceOf(DomainNotFoundException.class);
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> { start.await(); return transfers.decide(offer.id(), fixture.recipient(), ACCEPT); });
            var b = pool.submit(() -> { start.await(); return transfers.decide(offer.id(), fixture.recipient(), ACCEPT); });
            start.countDown();
            assertThat(a.get(15, TimeUnit.SECONDS).status()).isEqualTo(ACCEPTED);
            assertThat(b.get(15, TimeUnit.SECONDS).status()).isEqualTo(ACCEPTED);
        }
        var skill = skillAdapter.findById(fixture.skill()).orElseThrow();
        assertThat(skill.getOwnerId()).isEqualTo(fixture.recipient());
        assertThat(skill.getVisibility()).isEqualTo(SkillVisibility.PRIVATE);
        assertThat(skill.getLatestVersionId()).isEqualTo(fixture.version());
        assertThat(jdbc.queryForObject("SELECT created_by FROM skill_version WHERE id = ?", String.class, fixture.version()))
                .isEqualTo(fixture.owner());
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM audit_log WHERE target_id = ? AND action = 'SKILL_OWNERSHIP_TRANSFER'
                  AND detail_json ->> 'status' = 'ACCEPTED'
                """, Integer.class, fixture.skill())).isEqualTo(1);
    }

    @Test
    void spaceOwnerNeedsApprovalAndASettledSkillBeforeRecipientCanAccept() {
        Fixture fixture = fixture(SkillVisibility.PUBLIC);
        var offer = transfers.submit(fixture.skill(), fixture.leader(), fixture.owner(), fixture.recipient(), null);
        assertThat(offer.status()).isEqualTo(AWAITING_OWNER);
        assertThatThrownBy(() -> transfers.get(offer.id(), fixture.recipient())).isInstanceOf(DomainNotFoundException.class);
        assertThatThrownBy(() -> transfers.decide(offer.id(), fixture.leader(), APPROVE)).isInstanceOf(DomainForbiddenException.class);
        assertThat(transfers.decide(offer.id(), fixture.owner(), APPROVE).status()).isEqualTo(AWAITING_RECIPIENT);
        jdbc.update("UPDATE skill_version SET status = 'SCANNING' WHERE id = ?", fixture.version());
        assertThatThrownBy(() -> transfers.decide(offer.id(), fixture.recipient(), ACCEPT)).isInstanceOf(DomainConflictException.class);
        assertThat(skillAdapter.findById(fixture.skill()).orElseThrow().getOwnerId()).isEqualTo(fixture.owner());
        jdbc.update("UPDATE skill_version SET status = 'PUBLISHED' WHERE id = ?", fixture.version());
        assertThat(transfers.decide(offer.id(), fixture.recipient(), ACCEPT).status()).isEqualTo(ACCEPTED);
    }

    @Test
    void recoveryRequiresReasonAndMemberReturningInvalidatesTheOriginalOffer() {
        Fixture fixture = fixture(SkillVisibility.NAMESPACE_ONLY);
        jdbc.update("DELETE FROM namespace_member WHERE namespace_id = ? AND user_id = ?", fixture.space(), fixture.owner());
        assertThatThrownBy(() -> transfers.submit(fixture.skill(), fixture.leader(), fixture.owner(), fixture.recipient(), " "))
                .isInstanceOf(com.iflytek.skillhub.domain.shared.exception.DomainBadRequestException.class);
        var offer = transfers.submit(fixture.skill(), fixture.leader(), fixture.owner(), fixture.recipient(), "交接维护");
        assertThat(offer.status()).isEqualTo(AWAITING_RECIPIENT);
        assertThat(offer.recovery()).isTrue();
        members.saveAndFlush(new NamespaceMember(fixture.space(), fixture.owner(), NamespaceRole.MEMBER));
        assertThatThrownBy(() -> transfers.decide(offer.id(), fixture.recipient(), ACCEPT)).isInstanceOf(DomainConflictException.class);
        assertThat(transfers.decide(offer.id(), fixture.leader(), CANCEL).status()).isEqualTo(CANCELLED);
    }

    @Test
    void cancelledFilterIncludesExpiredOffersAndExcludesActiveOffers() {
        Fixture fixture = fixture(SkillVisibility.PRIVATE);
        var cancelled = transfers.submit(fixture.skill(), fixture.owner(), fixture.owner(), fixture.recipient(), null);
        transfers.decide(cancelled.id(), fixture.owner(), CANCEL);
        var expired = transfers.submit(fixture.skill(), fixture.owner(), fixture.owner(), fixture.recipient(), null);
        jdbc.update("UPDATE skill_ownership_transfer SET expires_at = now() - interval '1 hour' WHERE id = ?", expired.id());

        var view = SkillOwnershipTransferService.View.OUTGOING;
        var filter = SkillOwnershipTransferService.Filter.CANCELLED;
        assertThat(transfers.list(fixture.owner(), 0, view, filter, "", ""))
                .extracting(SkillOwnershipTransferService.SkillTransferEntry::status)
                .containsExactly(EXPIRED, CANCELLED);
        var active = transfers.submit(fixture.skill(), fixture.owner(), fixture.owner(), fixture.recipient(), null);
        assertThat(transfers.list(fixture.owner(), 0, view, filter, "", ""))
                .extracting(SkillOwnershipTransferService.SkillTransferEntry::id)
                .containsExactly(expired.id(), cancelled.id());
        assertThat(transfers.list(fixture.owner(), 0, view, SkillOwnershipTransferService.Filter.PENDING, "", ""))
                .extracting(SkillOwnershipTransferService.SkillTransferEntry::id)
                .containsExactly(active.id());
    }

    @Test
    void databaseRejectsSameSlugFromAnotherOwnerEvenWithoutAPublishedVersion() {
        Fixture fixture = fixture(SkillVisibility.PUBLIC);
        jdbc.update("UPDATE skill_version SET status = 'UPLOADED' WHERE id = ?", fixture.version());
        assertThatThrownBy(() -> skills.saveAndFlush(new Skill(fixture.space(), "demo", fixture.recipient(), SkillVisibility.PRIVATE)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private Fixture fixture(SkillVisibility visibility) {
        return new TransactionTemplate(transactions).execute(status -> {
            jdbc.update("UPDATE registry_operating_mode SET mode = 'ADVANCED' WHERE id = 1");
            String suffix = UUID.randomUUID().toString().substring(0, 8);
            String leader = "leader-" + suffix;
            String owner = "owner-" + suffix;
            String recipient = "recipient-" + suffix;
            users.saveAndFlush(new UserAccount(leader, leader, null, null));
            users.saveAndFlush(new UserAccount(owner, owner, null, null));
            users.saveAndFlush(new UserAccount(recipient, recipient, null, null));
            long space = namespaces.saveAndFlush(new Namespace("transfer-" + suffix, "Transfer test", leader)).getId();
            members.saveAndFlush(new NamespaceMember(space, leader, NamespaceRole.OWNER));
            members.saveAndFlush(new NamespaceMember(space, owner, NamespaceRole.MEMBER));
            members.saveAndFlush(new NamespaceMember(space, recipient, NamespaceRole.MEMBER));
            Skill skill = skills.saveAndFlush(new Skill(space, "demo", owner, visibility));
            SkillVersion version = new SkillVersion(skill.getId(), "1.0.0", owner);
            version.setStatus(SkillVersionStatus.PUBLISHED);
            long versionId = versions.saveAndFlush(version).getId();
            skill.setLatestVersionId(versionId);
            skills.saveAndFlush(skill);
            return new Fixture(space, skill.getId(), versionId, leader, owner, recipient);
        });
    }

    private record Fixture(long space, long skill, long version, String leader, String owner, String recipient) {}
}

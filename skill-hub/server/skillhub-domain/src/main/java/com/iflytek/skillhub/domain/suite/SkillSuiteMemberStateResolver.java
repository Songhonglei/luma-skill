package com.iflytek.skillhub.domain.suite;

import com.iflytek.skillhub.domain.skill.Skill;
import com.iflytek.skillhub.domain.skill.SkillRepository;
import com.iflytek.skillhub.domain.skill.SkillVersion;
import com.iflytek.skillhub.domain.skill.SkillVersionRepository;
import com.iflytek.skillhub.domain.skill.SkillVisibility;
import com.iflytek.skillhub.domain.skill.VisibilityChecker;
import com.iflytek.skillhub.domain.namespace.Namespace;
import com.iflytek.skillhub.domain.namespace.NamespaceRepository;
import com.iflytek.skillhub.domain.namespace.NamespaceRole;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.function.BiPredicate;
import java.util.stream.Stream;
import java.util.stream.Collectors;

/** Resolves live Skill state for immutable Suite member references without coordinate relinking. */
@Service
public class SkillSuiteMemberStateResolver {

    @org.springframework.beans.factory.annotation.Autowired
    private com.iflytek.skillhub.domain.registry.RegistryModePolicy registryMode;

    private final SkillRepository skillRepository;
    private final SkillVersionRepository skillVersionRepository;
    private final NamespaceRepository namespaceRepository;
    private final VisibilityChecker visibilityChecker;

    public SkillSuiteMemberStateResolver(
            SkillRepository skillRepository,
            SkillVersionRepository skillVersionRepository,
            NamespaceRepository namespaceRepository,
            VisibilityChecker visibilityChecker
    ) {
        this.skillRepository = skillRepository;
        this.skillVersionRepository = skillVersionRepository;
        this.namespaceRepository = namespaceRepository;
        this.visibilityChecker = visibilityChecker;
    }

    public List<SkillSuiteMemberState> resolve(List<SkillSuiteVersionMember> members) {
        return resolve(members, (skill, version) -> false);
    }

    /** Resolves live member state and applies the canonical Skill visibility policy for this viewer. */
    public List<SkillSuiteMemberState> resolveForViewer(
            List<SkillSuiteVersionMember> members,
            String userId,
            Map<Long, NamespaceRole> namespaceRoles,
            Set<String> platformRoles
    ) {
        return resolve(members, (skill, version) -> visibilityChecker.canAccess(
                skill, userId, namespaceRoles, platformRoles)
                && (version.getRestrictedToNamespaceId() == null
                    || visibilityChecker.canReadVersion(skill, version, userId, namespaceRoles)));
    }

    private List<SkillSuiteMemberState> resolve(
            List<SkillSuiteVersionMember> members,
            BiPredicate<Skill, SkillVersion> viewerAccess
    ) {
        List<Long> versionIds = members.stream()
                .map(SkillSuiteVersionMember::getSkillVersionId)
                .filter(java.util.Objects::nonNull)
                .distinct()
                .toList();
        Map<Long, SkillVersion> versions = skillVersionRepository.findByIdIn(versionIds).stream()
                .collect(Collectors.toMap(SkillVersion::getId, Function.identity()));

        List<Long> skillIds = versions.values().stream()
                .map(SkillVersion::getSkillId)
                .distinct()
                .toList();
        Map<Long, Skill> skills = skillRepository.findByIdIn(skillIds).stream()
                .collect(Collectors.toMap(Skill::getId, Function.identity()));

        List<Long> namespaceIds = Stream.concat(
                skills.values().stream().map(Skill::getNamespaceId),
                versions.values().stream().map(SkillVersion::getRestrictedToNamespaceId).filter(java.util.Objects::nonNull))
                .distinct()
                .toList();
        Map<Long, Namespace> namespaces = namespaceRepository.findByIdIn(namespaceIds).stream()
                .collect(Collectors.toMap(Namespace::getId, Function.identity()));

        boolean singleSpace = registryMode != null && registryMode.singleSpace();
        return members.stream()
                .map(member -> resolveOne(member, versions, skills, namespaces, viewerAccess, singleSpace))
                .toList();
    }

    private SkillSuiteMemberState resolveOne(
            SkillSuiteVersionMember member,
            Map<Long, SkillVersion> versions,
            Map<Long, Skill> skills,
            Map<Long, Namespace> namespaces,
            BiPredicate<Skill, SkillVersion> viewerAccess,
            boolean singleSpace
    ) {
        SkillVersion version = versions.get(member.getSkillVersionId());
        if (version == null || !java.util.Objects.equals(version.getSkillId(), member.getSkillId())) {
            return SkillSuiteMemberState.deleted(member.getSkillId(), member.getSkillVersionId());
        }
        Skill skill = skills.get(version.getSkillId());
        if (skill == null) {
            return SkillSuiteMemberState.deleted(member.getSkillId(), member.getSkillVersionId());
        }
        Namespace namespace = namespaces.get(skill.getNamespaceId());
        if (namespace == null || (singleSpace && namespace.getType() != com.iflytek.skillhub.domain.namespace.NamespaceType.GLOBAL)) {
            return SkillSuiteMemberState.deleted(member.getSkillId(), member.getSkillVersionId());
        }
        Namespace audience = version.getRestrictedToNamespaceId() == null ? namespace
                : namespaces.get(version.getRestrictedToNamespaceId());
        if (audience == null) {
            return SkillSuiteMemberState.deleted(member.getSkillId(), member.getSkillVersionId());
        }
        SkillVisibility visibility = version.getRestrictedToNamespaceId() != null
                && skill.getVisibility() == SkillVisibility.PUBLIC ? SkillVisibility.NAMESPACE_ONLY : skill.getVisibility();
        return new SkillSuiteMemberState(
                skill.getId(), version.getId(), version.getRestrictedToNamespaceId() == null
                        ? skill.getNamespaceId() : version.getRestrictedToNamespaceId(), skill.getDisplayName(), skill.getSummary(),
                audience.getStatus(), visibility,
                skill.getStatus(), skill.isHidden(), version.getStatus(), version.isDownloadReady(),
                version.getYankedAt() != null, viewerAccess.test(skill, version));
    }
}

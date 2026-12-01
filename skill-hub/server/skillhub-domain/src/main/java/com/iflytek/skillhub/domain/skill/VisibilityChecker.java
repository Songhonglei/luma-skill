package com.iflytek.skillhub.domain.skill;

import com.iflytek.skillhub.domain.namespace.NamespaceRole;

import java.util.Map;
import java.util.Set;

/**
 * Evaluates whether a caller may read a skill based on publication state, visibility, ownership,
 * and namespace roles.
 */
public class VisibilityChecker {

    public boolean canAccess(Skill skill, String currentUserId, Map<Long, NamespaceRole> userNamespaceRoles) {
        return canAccess(skill, currentUserId, userNamespaceRoles, Set.of());
    }

    public boolean canAccess(Skill skill, String currentUserId, Map<Long, NamespaceRole> userNamespaceRoles, Set<String> platformRoles) {
        Map<Long, NamespaceRole> roles = userNamespaceRoles != null ? userNamespaceRoles : Map.of();
        if (isSuperAdmin(platformRoles)) {
            return true;
        }
        if (skill.isHidden()) {
            return isOwner(skill, currentUserId) || isAdminOrAbove(roles.get(skill.getNamespaceId()));
        }
        if (skill.getLatestVersionId() == null) {
            return isOwner(skill, currentUserId);
        }
        return switch (skill.getVisibility()) {
            case PUBLIC -> true;
            case NAMESPACE_ONLY -> isOwner(skill, currentUserId) || roles.containsKey(skill.getNamespaceId());
            case PRIVATE -> isOwner(skill, currentUserId) || isAdminOrAbove(roles.get(skill.getNamespaceId()));
        };
    }

    public boolean canReadCoordinate(Skill skill, Long namespaceId, String userId,
                                     Map<Long, NamespaceRole> roles) {
        if (java.util.Objects.equals(skill.getNamespaceId(), namespaceId)) {
            return true;
        }
        return java.util.Objects.equals(skill.getOriginalNamespaceId(), namespaceId)
                && (skill.getOriginalVisibility() == SkillVisibility.PUBLIC
                    || isOwner(skill, userId)
                    || (userId != null && roles != null && roles.containsKey(namespaceId)));
    }

    public boolean canReadVersion(Skill skill, SkillVersion version, String userId,
                                  Map<Long, NamespaceRole> roles) {
        Long namespaceId = version.getRestrictedToNamespaceId();
        return namespaceId == null || isOwner(skill, userId)
                || (userId != null && roles != null && roles.containsKey(namespaceId));
    }

    private boolean isOwner(Skill skill, String currentUserId) {
        return currentUserId != null && skill.getOwnerId().equals(currentUserId);
    }

    private boolean isAdminOrAbove(NamespaceRole role) {
        return role == NamespaceRole.ADMIN || role == NamespaceRole.OWNER;
    }

    private boolean isSuperAdmin(Set<String> platformRoles) {
        return platformRoles != null && platformRoles.contains("SUPER_ADMIN");
    }
}

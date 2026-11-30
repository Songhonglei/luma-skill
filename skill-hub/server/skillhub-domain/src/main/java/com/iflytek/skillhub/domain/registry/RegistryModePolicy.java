package com.iflytek.skillhub.domain.registry;

import com.iflytek.skillhub.domain.namespace.NamespaceType;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Component;

@Component
public class RegistryModePolicy {
    @PersistenceContext
    private EntityManager entityManager;

    public RegistryMode current() {
        return read("");
    }

    /** Hold the shared row lock through the surrounding business transaction. */
    public RegistryMode forMutation() {
        return read(" FOR SHARE");
    }

    public boolean singleSpace() {
        RegistryMode mode = current();
        return mode != null && mode.singleSpace();
    }

    public static void requireNamespace(RegistryMode mode, NamespaceType type) {
        if (mode != null && mode.singleSpace() && type != NamespaceType.GLOBAL) {
            throw new DomainForbiddenException("error.registry.mode.globalOnly");
        }
    }

    public void requireDistribution(NamespaceType type) {
        requireNamespace(current(), type);
    }

    private RegistryMode read(String lock) {
        String mode = (String) entityManager.createNativeQuery(
                "SELECT mode FROM registry_operating_mode WHERE id = 1" + lock).getSingleResult();
        return mode == null ? null : RegistryMode.valueOf(mode);
    }
}

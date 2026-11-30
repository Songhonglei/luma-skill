package com.iflytek.skillhub.domain.registry;

public enum RegistryMode {
    AGILE, STANDARD, ADVANCED;

    public boolean singleSpace() {
        return this != ADVANCED;
    }
}

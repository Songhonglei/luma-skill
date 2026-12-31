package com.iflytek.skillhub.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import jakarta.validation.constraints.*;

public final class UsageData {
    private UsageData() {}
    public record UsageSpace(long id,String label) {}
    public record UsageDay(String day,long downloads,Long installs) {}
    public record UsageSkill(long id,String coordinate,String name,long downloads,Long installs,
                             long stars,long subscriptions,long open) {}
    public record UsageVersion(String version,long downloads,Long installs) {}
    public record UsageSource(String source,long downloads,long installs) {}
    public record UsageReport(Instant updatedAt, Instant startedAt, int days, List<UsageSpace> spaces,
                              List<UsageDay> trend, List<UsageSkill> skills, List<UsageVersion> versions,
                              List<UsageSource> sources) {}
    public record PopularTerm(String term,long searches,long empty) {}
    public record SearchReport(Instant updatedAt,Instant startedAt,int days,boolean termsEnabled,
                               long searches,long empty,long semantic,long fallback,List<PopularTerm> terms) {}
    public record InstallReceipt(@NotNull UUID eventId, @Positive long versionId) {}
    public record KeywordSetting(@NotNull Boolean enabled) {}
}

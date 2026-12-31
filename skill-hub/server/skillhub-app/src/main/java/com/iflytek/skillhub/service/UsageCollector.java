package com.iflytek.skillhub.service;

import com.iflytek.skillhub.domain.event.SkillDownloadedEvent;
import com.iflytek.skillhub.domain.social.event.SkillStarredEvent;
import com.iflytek.skillhub.domain.social.event.SkillSubscribedEvent;
import com.iflytek.skillhub.dto.UsageData.InstallReceipt;
import com.iflytek.skillhub.repository.UsageRepository;
import java.util.*;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionalEventListener;

@Service
public class UsageCollector {
    private final UsageRepository repository;
    public UsageCollector(UsageRepository repository) { this.repository=repository; }

    // No user text, coordinates or search fragments beyond predefined labels.
    private static final Set<String> VOCABULARY = Set.of("pdf","excel","csv","python","ppt","word","json",
            "invoice","extract","meeting notes","translation","pdf to excel","合同审核","会议纪要","语音转写",
            "提取","发票识别","发票","提取发票金额","数据分析","翻译","总结","代码审查","pdf 转 excel");

    public void search(String intent, String query, String mode, boolean empty) {
        if (intent == null || query == null || query.isBlank()) return;
        UUID event;
        try { event=UUID.fromString(intent); } catch (IllegalArgumentException ignored) { return; }
        String keyword=query.strip().toLowerCase(Locale.ROOT);
        record(event,"SEARCH",0,0,mode,VOCABULARY.contains(keyword) ? keyword : "",empty);
    }

    @TransactionalEventListener(fallbackExecution=true)
    public void download(SkillDownloadedEvent e) {
        record(UUID.randomUUID(),"DOWNLOAD",e.skillId(),e.versionId(),"registry","",false);
    }

    @TransactionalEventListener(fallbackExecution=true)
    public void star(SkillStarredEvent e) {
        record(UUID.randomUUID(),"STAR",e.skillId(),0,"","",false);
    }

    @TransactionalEventListener(fallbackExecution=true)
    public void subscription(SkillSubscribedEvent e) {
        record(UUID.randomUUID(),"SUBSCRIBE",e.skillId(),0,"","",false);
    }

    public void install(InstallReceipt receipt, String user) {
        repository.receipt(receipt,user);
    }

    private void record(UUID id,String kind,long skill,long version,String source,String term,boolean empty) {
        try {
            repository.record(id,kind,skill,version,source,term,empty);
        } catch (RuntimeException unavailable) {
            LoggerFactory.getLogger(UsageCollector.class).warn("Usage event unavailable: {}",kind);
        }
    }

    @Scheduled(cron="0 5 * * * *",zone="UTC")
    public void rollup() { repository.rollup(); }
}

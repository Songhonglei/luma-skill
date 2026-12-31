package com.iflytek.skillhub.domain.authoring;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.List;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** A prior revision references immutable blobs within this draft only. */
@Entity
@Table(name = "draft_revision")
public class DraftRevision {
    public record Entry(String path, String sha256, long size, String contentType) {
        public static Entry of(DraftFile file) {
            return new Entry(file.getFilePath(), file.getSha256(), file.getSize(), file.getContentType());
        }
    }

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long draftId;
    private Integer revision;
    private Instant savedAt;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private List<Entry> manifest;

    protected DraftRevision() {}

    public DraftRevision(SkillDraft draft, List<DraftFile> files) {
        this.draftId = draft.getId();
        this.revision = draft.getRevision();
        this.savedAt = draft.getUpdatedAt();
        this.manifest = files.stream().map(Entry::of).toList();
    }

    public Integer getRevision() { return revision; }
    public Instant getSavedAt() { return savedAt; }
    public List<Entry> getManifest() { return manifest; }
}

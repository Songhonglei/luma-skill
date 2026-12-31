package com.iflytek.skillhub.domain.authoring;

import java.util.List;
import java.util.Optional;

public interface DraftRevisionRepository {
    DraftRevision save(DraftRevision revision);
    List<Integer> revisions(Long draftId);
    Optional<DraftRevision> findByDraftIdAndRevision(Long draftId, Integer revision);
    List<DraftRevision> findByDraftId(Long draftId);
}

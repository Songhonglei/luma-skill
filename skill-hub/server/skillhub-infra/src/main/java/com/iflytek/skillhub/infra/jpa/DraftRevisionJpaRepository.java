package com.iflytek.skillhub.infra.jpa;

import com.iflytek.skillhub.domain.authoring.DraftRevision;
import com.iflytek.skillhub.domain.authoring.DraftRevisionRepository;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface DraftRevisionJpaRepository extends JpaRepository<DraftRevision, Long>, DraftRevisionRepository {
    @Override
    @Query("select r.revision from DraftRevision r where r.draftId = ?1 order by r.revision desc")
    List<Integer> revisions(Long draftId);
}

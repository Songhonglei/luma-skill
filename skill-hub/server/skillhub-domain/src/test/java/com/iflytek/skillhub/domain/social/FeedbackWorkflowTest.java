package com.iflytek.skillhub.domain.social;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import com.iflytek.skillhub.domain.shared.exception.DomainConflictException;
import com.iflytek.skillhub.domain.shared.exception.DomainForbiddenException;

class FeedbackWorkflowTest {
    @Test
    void participantsHaveDifferentTransitions() {
        assertEquals("WORKING",FeedbackWorkflow.next("OPEN","START",false,true));
        assertEquals("RESOLVED",FeedbackWorkflow.next("WORKING","RESOLVE",false,true));
        assertEquals("OPEN",FeedbackWorkflow.next("RESOLVED","REOPEN",true,false));
        assertEquals("CLOSED",FeedbackWorkflow.next("OPEN","CLOSE",true,false));
        assertThrows(DomainForbiddenException.class,()->FeedbackWorkflow.next("OPEN","RESOLVE",true,false));
        assertThrows(DomainForbiddenException.class,()->FeedbackWorkflow.next("OPEN","REPLY",false,false));
        assertThrows(DomainConflictException.class,()->FeedbackWorkflow.next("WORKING","START",false,true));
    }
}
